// Test double for the MQTT.js transport contract. The real broker is tested separately.
window.mqtt={connect(){
  const handlers=new Map();let socket,topic;
  const emit=(event,...args)=>{for(const listener of handlers.get(event)||[])listener(...args);};
  const client={connected:true,
    on(event,fn){const values=handlers.get(event)||[];values.push(fn);handlers.set(event,values);return client;},
    subscribe(value,options,callback){topic=value;socket=new WebSocket(`wss://relay.film.test/${topic}`);socket.onopen=()=>callback(null,[{topic,qos:0}]);socket.onmessage=event=>emit('message',topic,event.data);socket.onclose=()=>{client.connected=false;emit('close');};},
    publish(value,payload,options,callback){if(options.retain || options.qos!==0)throw new Error('Chat must be ephemeral QoS0');socket.send(payload);callback?.(null);},
    removeAllListeners(){handlers.clear();},end(){client.connected=false;socket?.close();},
  };
  queueMicrotask(()=>emit('connect'));return client;
}};
