'use strict';
// Receives only a completed log and a root event. No later jobs, prompts or expected answers.
function trace(rows,root){
 const facts=new Map(rows.map(r=>[r.id,r]));
 if(facts.size!==rows.length)throw Error('duplicate record');
 const used=new Set,visiting=new Set;
 function visit(id){
   if(visiting.has(id)||!facts.has(id))throw Error('unresolved dependency');
   if(used.has(id))return;
   visiting.add(id);for(const parent of facts.get(id).from)visit(parent);
   visiting.delete(id);used.add(id);
 }
 visit(root);
 return rows.filter(r=>used.has(r.id)).map(({id,scope,what,from})=>
   id+' ['+scope+'] '+what+(from.length?' ← '+from.join('＋'):'')).join('\n');
}
module.exports={trace};
