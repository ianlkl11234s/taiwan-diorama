// omit() takes a footprint and ignores anything with fewer than three corners.
export const coversPoint=(plan,x,y)=>plan.some(p=>p.omit([[x,y],[x+.1,y],[x,y+.1]]));
