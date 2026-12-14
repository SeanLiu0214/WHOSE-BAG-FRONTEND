import {ApiError} from './api-error.mts';
export const uuid = (value:unknown):value is string => typeof value==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
export function parseQuoteItems(value:unknown) {
  if(!Array.isArray(value)||value.length>100) return invalid();
  const keys=new Set<string>();
  return value.map(input=>{
    const item=object(input),id=str(item.id),variant=str(item.variant,40),quantity=item.quantity,seenPrice=item.seenPrice;
    if(!/^[a-zA-Z0-9][a-zA-Z0-9-]*$/.test(id)||variant!=='default'||typeof quantity!=='number'||!Number.isInteger(quantity)||quantity<1||quantity>999||
      (seenPrice!==undefined&&(typeof seenPrice!=='number'||!Number.isFinite(seenPrice)||seenPrice<0))||keys.has(id)) return invalid();
    keys.add(id);
    return {id,variant,quantity,seenPrice:seenPrice as number|undefined};
  });
}

export function object(value:unknown):Record<string,unknown> {
  return value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : invalid();
}

export function str(value:unknown, max=120):string {
  return typeof value==='string' && value.length<=max && !value.includes('\0') ? value : invalid();
}

export function taipei(value:string):string|null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return invalid();
  const local = new Date(value + ':00+08:00');
  if (!Number.isFinite(+local) || new Date(+local+8*3600000).toISOString().slice(0,16)!==value) return invalid();
  return local.toISOString();
}

export async function readBytes(request:Request,max:number) {
  if(!request.body) return invalid();
  const chunks:Uint8Array[]=[];
  let length=0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    length+=chunk.byteLength;
    if(length>max) throw new ApiError(413,'too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,length);
}

export async function readJson(request:Request) {
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json') return invalid();
  const bytes=await readBytes(request,196608);
  try {return JSON.parse(bytes.toString('utf8')) as unknown;} catch {return invalid();}
}
const invalid = ():never => {throw new ApiError(400,'invalid_product');};
