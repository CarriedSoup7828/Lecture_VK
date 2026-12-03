let engine;
self.onmessage=async({data})=>{
 try{
 const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');
 env.allowLocalModels=false;env.useBrowserCache=true;env.backends.onnx.wasm.numThreads=1;
 env.backends.onnx.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/';
 const loaded=new Map();let lastTick=0;
 const pipe=await (engine??=pipeline('automatic-speech-recognition','Xenova/whisper-base',{quantized:true,progress_callback:e=>{
 if(e.status==='progress'){loaded.set(e.file,e.loaded||0);if(Date.now()-lastTick>350){lastTick=Date.now();self.postMessage({status:'Загрузка модели · '+Math.round([...loaded.values()].reduce((a,b)=>a+b,0)/1048576)+' МБ'})}}
 }}));
 let chunks=0;self.postMessage({status:'Распознавание речи на устройстве…'});
 const out=await pipe(data.audio,{language:'russian',task:'transcribe',chunk_length_s:30,stride_length_s:5,return_timestamps:true,chunk_callback_function:()=>{chunks++;self.postMessage({status:'Распознавание · обработано фрагментов: '+chunks})}});
 const text=(out.chunks||[]).map(c=>c.text.trim()).filter(Boolean).join('\n')||out.text?.trim();

 self.postMessage({done:true,text});
 }catch(err){self.postMessage({error:true,detail:String(err?.message||err)})}
};
