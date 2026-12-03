let dbPromise;
function openDB(){
 if(!dbPromise)dbPromise=new Promise((ok,fail)=>{let req=indexedDB.open('lektoriya.workspace',1);req.onupgradeneeded=()=>{for(const name of ['lectures','media'])req.result.createObjectStore(name,{keyPath:'id'})};req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error)});
 return dbPromise;
}
async function all(){const db=await openDB();return new Promise((ok,fail)=>{const r=db.transaction('lectures').objectStore('lectures').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})}
async function save(l,media){const db=await openDB();return new Promise((ok,fail)=>{const tx=db.transaction(media?['lectures','media']:['lectures'],'readwrite');tx.objectStore('lectures').put(l);if(media)tx.objectStore('media').put({id:l.id,blob:media});tx.oncomplete=()=>ok();tx.onerror=()=>fail(tx.error);tx.onabort=()=>fail(tx.error)})}
async function getMedia(id){const db=await openDB();return new Promise((ok,fail)=>{const r=db.transaction('media').objectStore('media').get(id);r.onsuccess=()=>ok(r.result?.blob);r.onerror=()=>fail(r.error)})}
export {all,save,getMedia};
