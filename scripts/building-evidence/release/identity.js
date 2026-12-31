// Exclude ephemeral array positions, including the tank owner. The live
// planner checks ownership, containment and clearance again on each pass.
export async function fingerprint(edit,final){
  const {id,source,hostH,h,base,from,tanks}=edit;
  const value=JSON.stringify([id,source,hostH,h,base,from,
    tanks.map(([x,y,r,z,,s])=>[x,y,r,z,s]),final]);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
