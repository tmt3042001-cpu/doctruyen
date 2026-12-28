const cdn='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
const model='https://huggingface.co/vnhellboy/vietnamese-piper-voices/resolve/main/vits-piper-vi_VN-diemdam-medium/vi_VN-diemdam-medium.onnx';
let session, words;
async function init(){
 
 importScripts(cdn+'ort.wasm.min.js');
 ort.env.wasm.numThreads=1;
 ort.env.wasm.wasmPaths=cdn;
 words=await (await fetch('vi-words.json')).json();
 const cache=await self.caches?.open('diemdam-v1').catch(()=>null);
 let response=await cache?.match(model);
 const cached=!!response;
 if(!response){
  postMessage({status:'Đang tải giọng • 64 MB'});
  response=await fetch(model);
  if(!response.ok) throw Error('HTTP '+response.status);
 }
 let bytes;
 if(response.body && !cached){
  const stream=response.body.getReader(), chunks=[];
  let size=0,last=-1;
  while(true){
   const part=await stream.read();
   if(part.done)break;
   chunks.push(part.value);
   size+=part.value.length;
   const percent=Math.min(100,Math.floor(100*size/63516182));
   if(percent!==last){last=percent;postMessage({status:'Tải Điềm Đạm • '+percent+'%'});}
  }
  bytes=await new Blob(chunks).arrayBuffer();
 }else bytes=await response.arrayBuffer();
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!=='821096ee1f6d424fd9d1a0ff83fd851637e5ff880e8aaf3c5b53be87269a6e26'){
  await cache?.delete(model); throw Error('Model mismatch');
 }
 if(cache&&!cached) await cache.put(model,new Response(bytes)).catch(()=>{});
 postMessage({status:'Đang khởi động bộ đọc…'});
 session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
}
const digits='không một hai ba bốn năm sáu bảy tám chín'.split(' ');
function number(s){
 if(s.length>9||s[0]==='0')return [...s].map(x=>digits[x]).join(' ');
 function read(n,full=false){
  if(n>=1000){
   const unit=n>=1000000?1000000:1000;
   return read(Math.floor(n/unit))+(unit===1000?' nghìn ':' triệu ')+(n%unit?read(n%unit,true):'');
  }
  let a=Math.floor(n/100),b=Math.floor(n/10)%10,c=n%10;
  return [(a||full)?digits[a]+' trăm':'',b>1?digits[b]+' mươi':b===1?'mười':(a||full)&&c?'lẻ':'',!c?'':b&&c===5?'lăm':b>1&&c===1?'mốt':digits[c]].join(' ');
 }
 return read(+s);
}
const punctuation={',':8,'.':10,':':11,';':12,'?':13,'!':4};
function encode(text){
 let ids=[1,0],space=false;
 const add=x=>ids.push(x,0);
 for(const token of text.normalize().toLowerCase().replace(/\d+/g,n=>' '+number(n)+' ').replace(/…+/g,'.').match(/[\p{L}]+|[,.!?;:]+/gu)||[]){
  if(punctuation[token[0]]){add(punctuation[token[0]]);space=true;continue}
  if(space)add(3);
  const seq=words[token]||[...token].flatMap(ch=>words[ch]||[]);
  seq.forEach(add);space=true;
 }
 if(!/[.!?]$/.test(text))add(10);
 ids.push(2);return ids;
}
let ready;
onmessage=async({data:{id,text}})=>{
 try{
  await (ready ||=init());
  postMessage({status:'Đang tạo giọng đọc…'});
  let ids=encode(text);
  if(ids.length>2100)throw Error('Câu quá dài');
  const tensor=(a)=>new ort.Tensor('int64',BigInt64Array.from(a,BigInt),[1,a.length]);
  const result=await session.run({input:tensor(ids),input_lengths:new ort.Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),scales:new ort.Tensor('float32',Float32Array.of(.667,1.02,.8),[3])});
  const audio=result[session.outputNames[0]].data.slice();
  if(!audio.length)throw Error('Empty');
  postMessage({id,audio},[audio.buffer]);
 }catch(e){postMessage({error:String(e)})}
};

