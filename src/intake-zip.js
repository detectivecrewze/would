const encoder=new TextEncoder();
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);return(crc^0xffffffff)>>>0;}
export function zipFiles(files){
 const parts=[],central=[];let offset=0,centralSize=0;
 for(const file of files){const name=encoder.encode(file.name),bytes=new Uint8Array(file.bytes),crc=crc32(bytes);const local=new Uint8Array(30+name.length),v=new DataView(local.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x0800,true);v.setUint32(14,crc,true);v.setUint32(18,bytes.length,true);v.setUint32(22,bytes.length,true);v.setUint16(26,name.length,true);local.set(name,30);parts.push(local,bytes);
 const entry=new Uint8Array(46+name.length),c=new DataView(entry.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint32(16,crc,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);entry.set(name,46);central.push(entry);centralSize+=entry.length;offset+=local.length+bytes.length;}
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:'application/zip'});
}
export async function downloadIntakeZip({id,request,apiBase}){
 const {files}=await request('/api/admin/orders/'+id+'/media-manifest');if(!files.length)throw Error('Belum ada foto atau MP3 pada versi bahan aktif.');
 const entries=[];let total=0;
 for(const[fileIndex,file]of files.entries()){
  const u=new URL(file.url),allowed=[new URL(apiBase).origin,location.origin];if(!allowed.includes(u.origin)||!u.pathname.startsWith('/media/crush-note/'+id+'/intake/'))throw Error('Alamat berkas tidak diizinkan.');
  const r=await fetch(u.href,{redirect:'error'});if(!r.ok)throw Error('Berkas belum dapat diunduh. Coba lagi.');const bytes=await r.arrayBuffer();total+=bytes.byteLength;if(bytes.byteLength!==file.size||total>60*1024*1024)throw Error('Ukuran berkas tidak sesuai.');entries.push({name:String(fileIndex+1).padStart(2,'0')+'-'+file.name.replace(/[^\p{L}\p{N}._-]/gu,'_').slice(0,120),bytes});
 }
 const url=URL.createObjectURL(zipFiles(entries)),a=document.createElement('a');a.href=url;a.download='Confession-'+id+'-bahan.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
