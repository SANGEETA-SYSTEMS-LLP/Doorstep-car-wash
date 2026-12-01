import { readFile, writeFile, unlink, access } from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('supabase');
const lines=s=>s.split(/\r?\n/).filter((_,i,a)=>!(i===a.length-1&&a[i]===''));
const read=async f=>(await readFile(path.join(root,f),'utf8')).replace(/^-- WashNow canonical schema section.*\r?\nBEGIN;\r?\n/m,'').replace(/\r?\nCOMMIT;\s*$/,'\n').trim();
const write=async(f,body)=>{const content=`-- WashNow canonical schema section. Run in the order listed in README.md.\nBEGIN;\n${body.trim()}\nCOMMIT;\n`;const count=lines(content).length;if(count>150)throw new Error(`${f} would have ${count} lines`);await writeFile(path.join(root,f),content);};
const pack=(items,max=145)=>{const out=[];let batch=[],count=0;for(const item of items){const n=lines(item).length+(batch.length?1:0);if(n>max)throw new Error(`One SQL statement has ${n} lines and cannot fit under 150`);if(batch.length&&count+n>max){out.push(batch);batch=[];count=0;}batch.push(item);count+=n;}if(batch.length)out.push(batch);return out;};
const suffix=n=>String.fromCharCode(97+n);

// Tables remain whole CREATE TABLE + ENABLE RLS blocks.
for(const file of ['02_identity_and_catalog_tables.sql','03_booking_and_operations_tables.sql','04_washer_and_finance_tables.sql']){
 try{await access(path.join(root,file));}catch{continue;}
 const sql=await read(file);const tables=[...sql.matchAll(/CREATE TABLE public\."([^"]+)" \([\s\S]*?ALTER TABLE public\."\1" ENABLE ROW LEVEL SECURITY;\s*/g)].map(m=>m[0].trim());
 if(!tables.length)throw new Error(`No tables found in ${file}`);
 const parts=pack(tables,147);const [,prefix,...words]=file.match(/^(\d+)_?(.*)\.sql$/);const label=words.join('');
 const outputs=[];for(let i=0;i<parts.length;i++){const dest=`${prefix}${suffix(i)}_${label}.sql`;await write(dest,parts[i].join('\n'));outputs.push(dest);}await unlink(path.join(root,file));console.log(`${file} -> ${outputs.join(', ')}`);
}

// Keep each PL/pgSQL function intact and group only whole functions.
for(const file of ['12_identity_and_shared_functions.sql','13_booking_lifecycle_functions.sql','14_washer_assignment_functions.sql','15_payment_and_refund_functions.sql','17_partner_payout_functions.sql']){
 try{await access(path.join(root,file));}catch{continue;}
 const sql=await read(file);const starts=[...sql.matchAll(/^CREATE OR REPLACE FUNCTION public\.[^(]+/gm)];const fns=starts.map((m,i)=>sql.slice(m.index,i+1<starts.length?starts[i+1].index:sql.length).trim()).filter(Boolean);
 const parts=pack(fns);const match=file.match(/^(\d+)_(.*)\.sql$/);const outputs=[];
 for(let i=0;i<parts.length;i++){const dest=`${match[1]}${suffix(i)}_${match[2]}.sql`;await write(dest,`SET check_function_bodies = off;\n${parts[i].join('\n')}\nSET check_function_bodies = on;`);outputs.push(dest);}await unlink(path.join(root,file));console.log(`${file} -> ${outputs.join(', ')}`);
}
