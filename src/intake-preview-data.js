// The original renderer reads a dedicated per-project preview snapshot here.
// This adapter never reads or writes the Self Edit draft key.
export function loadGift(){
 const id=new URL(location.href).searchParams.get('intake');
 if(!['localhost','127.0.0.1','[::1]','would.for-you-always.my.id'].includes(location.hostname)||!/^crush-note-[a-z0-9-]+$/.test(id||''))throw Error('Preview Studio tidak tersedia.');
 const value=JSON.parse(localStorage.getItem('confession:studio-preview:'+id)||'null');
 if(!value||value.id!==id)throw Error('Buka preview dari Studio project terkait.');
 return structuredClone(value);
}
