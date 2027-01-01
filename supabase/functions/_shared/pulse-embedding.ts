type Session = {run(text:string, options:{mean_pool:true;normalize:true}):Promise<number[]>};
let model: Session | undefined;
export async function embedPulse(text:string) {
  const runtime = globalThis as typeof globalThis & {Supabase:{ai:{Session:new(name:string)=>Session}}};
  model ??= new runtime.Supabase.ai.Session('gte-small');
  const values=Array.from(await model.run(text,{mean_pool:true,normalize:true}));
  if(values.length!==384 || !values.every(Number.isFinite)) throw Error('Invalid knowledge embedding');
  return values;
}
