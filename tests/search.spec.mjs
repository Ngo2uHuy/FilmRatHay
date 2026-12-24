import { test, expect } from '@playwright/test';
import { setup, movies } from './helpers.mjs';

test('search tất cả nguồn đồng thời, tách năm và giữ phân trang', async ({page}) => {
  await setup(page);
  let phimStarted=false,nguonStarted=false;
  let release;const both=new Promise(resolve=>release=resolve);
  const calls=[];
  for(const [pattern,provider] of [['https://phimapi.com/v1/api/tim-kiem*','phimapi'],['https://phim.nguonc.com/api/films/search*','nguonc']]){
    await page.route(pattern, async route=>{
      calls.push(new URL(route.request().url()));
      if(provider==='phimapi')phimStarted=true;else nguonStarted=true;
      if(phimStarted&&nguonStarted)release();
      await both;
      const movie={...movies[0],name:'Nhân Danh',origin_name:'Proxies',original_name:'Proxies',slug:provider==='phimapi'?'proxies':'nhan-danh',year:2026};
      const items=[movie,{...movie,slug:'old-version',year:2017}];
      await route.fulfill({contentType:'application/json',body:JSON.stringify(provider==='phimapi'?{items,pagination:{currentPage:1,totalPages:3}}:{items,paginate:{current_page:1,total_page:2}})});
    });
  }
  await page.goto('/search?q=proxies%202026');
  await expect(page.locator('.movie-card')).toHaveCount(2);
  expect(calls.map(url=>url.searchParams.get('keyword'))).toEqual(['proxies','proxies']);
  await expect(page.locator('.movie-meta')).toContainText(['PhimAPI','NguonC']);
  await expect(page.locator('.results-label')).toContainText('Trang 1 / 3');
});

test('một nguồn lỗi vẫn hiển thị kết quả kèm trạng thái nguồn', async ({page})=>{
  await setup(page);
  await page.route('https://phimapi.com/v1/api/tim-kiem*',route=>route.fulfill({status:503,body:'{}'}));
  await page.goto('/search?q=test');
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await expect(page.locator('.source-notice')).toContainText('503');
});

test('lọc năm không mất nút chuyển trang khi trang đầu chưa có phim khớp',async({page})=>{
  await setup(page);
  await page.route('https://phimapi.com/v1/api/tim-kiem*',route=>{
    const current=Number(new URL(route.request().url()).searchParams.get('page')||1);
    return route.fulfill({contentType:'application/json',body:JSON.stringify({items:[{...movies[0],year:current===1?2025:2026}],pagination:{currentPage:current,totalPages:2}})});
  });
  await page.route('https://phim.nguonc.com/api/films/search*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({items:[],paginate:{current_page:1,total_page:1}})}));
  await page.goto('/search?q=sample%202026');
  await expect(page.getByRole('heading',{name:'Chưa tìm thấy câu chuyện này'})).toBeVisible();
  await page.getByRole('link',{name:'Trang sau'}).click();
  await expect(page.locator('.movie-card')).toHaveCount(1);
  await expect(page.locator('.results-label')).toContainText('Trang 2 / 2');
});

test('không bịa Coming soon khi cả hai nguồn không có kết quả hoặc đều lỗi',async({page})=>{
  await setup(page);
  await page.goto('/search?q=khong-co');
  await expect(page.getByRole('heading',{name:'Chưa tìm thấy câu chuyện này'})).toBeVisible();
  await expect(page.getByText('COMING SOON',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Tìm trailer trên YouTube'})).toHaveAttribute('href',/search_query=khong-co/);
  await page.route('https://phimapi.com/v1/api/tim-kiem*',route=>route.fulfill({status:503,body:'{}'}));
  await page.route('https://phim.nguonc.com/api/films/search*',route=>route.fulfill({status:503,body:'{}'}));
  await page.goto('/search?q=another-query');
  await expect(page.getByRole('alert')).toContainText('Không kết nối được');
});

test('phim có metadata trailer nhưng chưa có bản phát hiện Coming soon',async({page})=>{
  await setup(page);
  await page.route('https://phimapi.com/phim/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({movie:{...movies[0],status:'trailer',episode_current:'Trailer',trailer_url:'https://www.youtube.com/watch?v=abcDEF12345'},episodes:[{server_name:'Vietsub',server_data:[{name:'Full',link_m3u8:'',link_embed:''}]}]})}));
  await page.goto('/movie/phimapi/cau-chuyen-1');
  await expect(page.getByText('Coming soon · Sắp có',{exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Bắt đầu xem'})).toHaveCount(0);
  await expect(page.locator('.episode-grid a')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Xem trailer',exact:true})).toBeVisible();
  await page.goto('/watch/phimapi/cau-chuyen-1');
  await expect(page.getByText('Coming soon · Sắp có',{exact:true})).toBeVisible();
  await expect(page.locator('video')).toHaveCount(0);
});
