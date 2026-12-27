const {basic,config,scatterScale}=require('./variants'),fs=require('node:fs');
const where='docs/stage4d1-audit/';
const names=['R0',...[5,9,4,3,5].flatMap((n,j)=>Array.from({length:n},(_,i)=>'ABCDE'[j]+(i+1))),...Array.from({length:14},(_,i)=>'R'+(i+1))];
const save=(k,table)=>fs.writeFileSync(where+k+'.csv',table.map(r=>r.join(',')).join('\n')+'\n');
const times=Array.from({length:1601},(_,k)=>(k-800)/10);
save('curves',[['e',...Array.from({length:6},(_,i)=>['A'+i,'step'+i]).flat()],...times.map(e=>[e,...Array.from({length:6},(_,i)=>[basic(e,i),basic(e+.5,i)-basic(e-.5,i)]).flat()])]);
save('settings',[['variant','A','B','C','D','E'],...names.map(v=>[v,...Object.values(config(v))])]);
save('sweet',[['S','C0','C1','C2','C3','C4'],...Array.from({length:101},(_,k)=>[k/100,...[0,1,2,3,4].map(c=>scatterScale(k/100,c))])]);
