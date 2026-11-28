import {inflateSync} from 'node:zlib';

/** Decode the two trusted bundled WOFF1 fonts to sfnt for resvg's font parser.
 * Format: https://www.w3.org/TR/WOFF/#WOFFHeader and #TableDirectory.
 * No request input reaches this loader; sizes are still checked before allocation.
 */
export function bundledWoffToSfnt(woff:Buffer):Buffer {
 if(woff.length<44||woff.toString('ascii',0,4)!=='wOFF'||woff.readUInt32BE(8)!==woff.length)throw Error('Invalid bundled WOFF font.');
 const count=woff.readUInt16BE(12),size=woff.readUInt32BE(16);
 if(count<1||count>128||44+count*20>woff.length||size<12+count*16||size>2000000||size%4)throw Error('Invalid bundled font size.');
 const sfnt=Buffer.alloc(size),selector=Math.floor(Math.log2(count)),search=16*2**selector;
 sfnt.writeUInt32BE(woff.readUInt32BE(4),0);sfnt.writeUInt16BE(count,4);sfnt.writeUInt16BE(search,6);sfnt.writeUInt16BE(selector,8);sfnt.writeUInt16BE(count*16-search,10);
 let cursor=12+count*16,head:number|undefined;
 for(let i=0;i<count;i++){
  const source=44+i*20,destination=12+i*16,offset=woff.readUInt32BE(source+4),compressed=woff.readUInt32BE(source+8),length=woff.readUInt32BE(source+12);
  if(offset<44+count*20||offset+compressed>woff.length||compressed>length||cursor+length>size)throw Error('Invalid bundled font table.');
  const input=woff.subarray(offset,offset+compressed),data=compressed===length?input:inflateSync(input,{maxOutputLength:length});
  if(data.length!==length)throw Error('Invalid bundled font table length.');
  woff.copy(sfnt,destination,source,source+4);sfnt.writeUInt32BE(woff.readUInt32BE(source+16),destination+4);sfnt.writeUInt32BE(cursor,destination+8);sfnt.writeUInt32BE(length,destination+12);data.copy(sfnt,cursor);
  if(woff.toString('ascii',source,source+4)==='head'){if(length<12)throw Error('Invalid bundled font header.');head=cursor;sfnt.writeUInt32BE(0,head+8);}
  cursor+=(length+3)&~3;
 }
 if(cursor!==size||head===undefined)throw Error('Incomplete bundled font.');
 let checksum=0;for(let i=0;i<size;i+=4)checksum=(checksum+sfnt.readUInt32BE(i))>>>0;
 sfnt.writeUInt32BE((0xb1b0afba-checksum)>>>0,head+8);return sfnt;
}
