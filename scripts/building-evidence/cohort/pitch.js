// Only the optional ridge may retreat to a flat roof. Keep all support and
// footprint intersections on the original fail-closed path.
import {optionalPitch as original} from '../support/guard.js';
export function optionalPitch(generate,report) {
  return original(()=>{
    try {
      return generate();
    } catch(error){
      if(!/^Unable to find segment #\d+ .* in SweepLine tree\.$/.test(error?.message)) throw error;
      report(error.message);
      return null;
    }
  },report);
}
