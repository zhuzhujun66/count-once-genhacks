// Run with node --test test/count-once.test.cjs (Node 20+). No install needed.
// Execute the same pure engine embedded in index.html, not a second implementation.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('index.html');
function inline(name) {
  const start = '<script id="' + name + '">';
  const pos = html.indexOf(start);
  assert.ok(pos > 0);
  return html.slice(pos + start.length,html.indexOf('</script>',pos));
}
const api = vm.runInNewContext(inline('engine') + '\nCountOnce', { TextEncoder });
const example = ['morning.csv','afternoon.csv'].map(name => ({name, text:read('examples/' + name)}));
const batch = api.assemble(example);
const pick = (record, group = 1) => ({type:'choose',group,record});
const undo = {type:'undo'};
const header = 'order_id,item,booth,units\n';
const source = (records,name='test.csv') => ({name, text:header + records});
const using = records => api.review(api.assemble([source(records)]));
const value = state => [state.total,state.counted,state.held.length,state.batch.repeats];
const plain = x => JSON.parse(JSON.stringify(x));

test('embedded example matches the two supplied CSVs byte for byte', () => {
  assert.deepEqual(plain(vm.runInNewContext(inline('sample') + '\nexample')),example);
});
test('one self-contained page, network connections disallowed', () => {
  assert.match(html,/default-src 'none'/);
  assert.match(html,/connect-src 'none'/);
  assert.doesNotMatch(html,/<(?:link|img|script)\b[^>]*\b(?:src|href)\s*=/i);
  assert.doesNotMatch(inline('application'),/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB)\b/);
  new vm.Script(inline('application'));
});
test('8 records become 6 orders with 20 confirmed units', () => {
  const state = api.review(batch);
  assert.equal(batch.rowCount,8);
  assert.equal(state.ledger.length,6);
  assert.deepEqual(value(state),[20,4,2,1]);
  assert.equal(state.ledger[1].chosen,null);
  assert.equal(state.ledger[5].group.blocker,'Invalid quantity');
  assert.equal(state.ledger[0].group.records.length,2);
});
test('2 and 5 yield independent totals and keep the exact source row', () => {
  assert.deepEqual(value(api.review(batch,[pick(0)])),[22,5,1,1]);
  const state = api.review(batch,[pick(1)]);
  assert.deepEqual(value(state),[25,5,1,1]);
  assert.equal(state.ledger[1].chosen.file,'afternoon.csv');
  assert.equal(state.ledger[1].chosen.row,3);
  assert.equal(state.items.get('Ribbon'),9);
  assert.deepEqual(value(api.review(batch)),[20,4,2,1]);
});
test('undo and reselect preserve history through a JSON round trip', () => {
  const state = api.review(batch,[pick(0),undo,pick(1)]);
  const restored = api.restore(api.save(state));
  assert.equal(api.save(restored),api.save(state));
  assert.equal(restored.total,25);
  assert.equal(restored.history.length,3);
  assert.equal(api.review(batch,[...restored.history,undo]).total,20);
});
test('order of the files cannot pick the winner', () => {
  const reverse = api.assemble([...example].reverse());
  assert.deepEqual(value(api.review(reverse)),[20,4,2,1]);
  assert.equal(api.review(reverse,[pick(0)]).total,25);
});
test('multiple holds undo independently with a last-in first-out stack', () => {
  const b = api.assemble([source('X,a,S,1\nX,a,S,3\nY,b,S,7\nY,b,S,8')]);
  const actions = [pick(1,0),pick(0,1)];
  assert.equal(api.review(b,actions).total,10);
  assert.equal(api.review(b,[...actions,undo]).total,3);
  assert.equal(api.review(b,[...actions,undo,undo]).total,0);
});
test('repeated variants keep all evidence and do not receive extra votes', () => {
  const b = api.assemble([source('X,a,S,1\nX,a,S,1\nX,a,S,2\nX,a,S,3\nX,a,S,3')]);
  assert.equal(b.groups[0].options.length,3);
  assert.deepEqual(value(api.review(b)),[0,0,1,2]);
  assert.equal(api.review(b,[pick(4,0)]).total,3);
  assert.equal(api.review(b,[pick(4,0)]).ledger[0].chosen.row,6);
});
test('quoted commas, doubled quotes, CRLF, BOM and logical row numbers', () => {
  const b=api.assemble([{name:'quoted.csv',text:'\uFEFFUnits,ORDER_ID,booth,item\r\n3,007,"A, B","four ""large""\r\npins"\r\n2,7,A,x\r\n'}]);
  assert.equal(b.groups[0].id,'007');
  assert.equal(b.groups[0].item,'four "large"\r\npins');
  assert.equal(b.groups[0].booth,'A, B');
  assert.equal(b.groups[1].records[0].row,3);
  assert.equal(api.review(b).total,5);
});
test('Chinese headers, reordered columns, trimmed edges and case-sensitive IDs', () => {
  const b=api.assemble([{name:'样例.csv',text:'门店,数量,订单号,商品\n 南门 , 5 ,Ａ1,手提袋\n南门,2,A1,手提袋\n南门,1,a1,手提袋'}]);
  assert.equal(api.review(b).total,8);
  assert.equal(b.groups.length,3);
  assert.equal(b.groups[0].booth,'南门');
});
test('do not join missing IDs, even if the rest of both rows matches', () => {
  assert.deepEqual(value(using(',X,S,2\n,X,S,2\nA,X,S,2')),[2,1,2,0]);
});
test('different products or booths block the whole ID', () => {
  for (const extra of ['X,b,S,5','X,a,N,5','X,,S,5','X,a,,5','X,a,S,-1']) {
    const b = api.assemble([source('X,a,S,5\n'+extra)]);
    assert.equal(b.groups[0].kind,'blocked');
    assert.equal(api.review(b).total,0);
    assert.throws(() => api.review(b,[pick(0,0)]));
  }
});
test('zero, signs, decimal text, formulas, exponents and excessive amounts are held', () => {
  for (const raw of ['0','-1','+1','1.0','1e2','01','', 'NaN','=1+1','1000000','０３']) {
    const state=using('X,a,S,'+raw);
    assert.deepEqual(value(state),[0,0,1,0]);
    assert.equal(state.held[0].reason,'Invalid quantity');
  }
});
test('reject bad quoting, field counts, duplicate columns and invisible controls', () => {
  for (const text of ['', header, header+'a,b,c', header+'a,b,c,1,2', header+'a,b,c,"1',
    header+'a,b",c,1',header+'a,"b"x,c,1',header+'a,b,c,1\n\n',header+'a,\x00,c,1',
    header+'a,\u202E,c,1','order_id,order_id,item,units\nA,b,c,1','a;b;c;d\n1;2;3;4']) {
    assert.throws(() => api.assemble([{name:'bad.csv',text}]));
  }
});
test('a bad second file rejects the batch without changing the first source', () => {
  const saved = JSON.stringify(example);
  assert.throws(() => api.assemble([example[0],source('X,Y')]),/test.csv.*row 2/);
  assert.equal(JSON.stringify(example),saved);
});
test('duplicate filenames, folder names, oversized batches and cells are rejected', () => {
  assert.throws(() => api.assemble([]));
  assert.throws(() => api.assemble(Array(17).fill(example[0])));
  assert.throws(() => api.assemble([example[0],example[0]]));
  assert.throws(() => api.assemble([source('a,b,c,1','../bad.csv')]));
  assert.throws(() => api.assemble([source('a,b,c,1','bad.xlsx')]));
  assert.throws(() => using('A,'+'x'.repeat(201)+',S,2'));
  assert.throws(() => using('界'.repeat(1666667)), /5 MB/);
});
test('neither invalid decisions nor saved sums can override the rules', () => {
  for (const events of [[undo],[pick(4)],[pick(-1)],[pick(0,0)],[pick(1,5)],[pick(1),pick(0)],
    [pick(0),undo,undo],[{ type:'free', units:9 }],[null],[pick('1')],[pick(0,-1)]]) {
    assert.throws(() => api.review(batch,events));
  }
  const raw = JSON.parse(api.save(api.review(batch,[pick(1)])));
  raw.total = 1000;
  assert.equal(api.restore(JSON.stringify(raw)).total,25);
  raw.sources[1].text=raw.sources[1].text.replace('5,A002','0,A002');
  assert.throws(() => api.restore(JSON.stringify(raw)));
  for (const bad of ['','{}','null','{"format":"count-once/4"}']) assert.throws(() => api.restore(bad));
});
test('one ledger row per ID, one source row per record, holds blank not zero', () => {
  const state = api.review(batch,[pick(1)]);
  const ledger = api.ledgerCSV(state), logs = api.evidenceCSV(state);
  assert.equal(ledger.split('\r\n').length,8);
  assert.equal(logs.split('\r\n').length,10);
  assert.match(ledger,/"A006","Sticker","North booth","","On hold"/);
  assert.match(ledger,/"A002","Ribbon","South booth","5","Reviewed".*"afternoon.csv","3"/);
  assert.match(logs,/"Not selected"/);
  assert.match(logs,/"Repeated"/);
});
test('CSV neutralizes formula prefixes, quotes stay escaped, JSON stays lossless', () => {
  const s=using('=SUM(A1),"+x, ""yes""",@b,7\n-X,＝f,＃,3');
  const csv = api.ledgerCSV(s);
  assert.ok(csv.startsWith('\uFEFF'));
  for (const fragment of ["'=SUM(A1)","'+x, \"\"yes\"\"","'@b","'-X","'＝f"]) assert.ok(csv.includes(fragment));
  assert.equal(api.restore(api.save(s)).ledger[0].group.id,'=SUM(A1)');
});
test('Map keys do not collide with inherited object properties', () => {
  const state = using('constructor,alpha,S,1\n__proto__,beta,S,2\ntoString,gamma,S,3');
  assert.deepEqual(value(state),[6,3,0,0]);
});
test('20,000 maximum orders sum exactly and the next row is rejected', () => {
  const sample = Array.from({length:20000},(_,i) => i + ',A,S,999999').join('\n');
  const large = using(sample);
  assert.equal(large.total,19999980000);
  assert.equal(large.ledger.length,20000);
  assert.equal(api.restore(api.save(large)).total,large.total);
  assert.throws(() => using(sample + '\nx,A,S,1'),/20,000/);
});
test('250 deterministic generated batches agree with an independent grouping oracle', () => {
  let seed=127;
  function random(n) { seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed%n; }
  for (let round=0;round<250;round++) {
    const rows = Array.from({length:30+random(28)},() => ['A'+random(21),'Ribbon',random(8)?'S':'N',random(6)]);
    const base = using(rows.map(row => row.join(',')).join('\n'));
    const ids = Array.from(new Set(rows.map(row => row[0])));
    let accepted=0,guess=0,after=0;
    const actions=[];
    ids.forEach((id,index) => {
      const match = rows.filter(row=>row[0]===id);
      const booths = new Set(match.map(row=>row[2]));
      const quantities = match.map(row=>row[3]);
      if (booths.size!==1 || quantities.includes(0)) return;
      const lo = Math.min(...quantities), hi = Math.max(...quantities);
      if (lo===hi) { accepted++; guess+=lo; }
      else actions.push(pick(quantities.indexOf(hi),index));
      after+=hi;
    });
    assert.equal(base.total,guess);
    assert.equal(base.counted,accepted);
    assert.equal(base.held.length,ids.length-accepted);
    assert.equal(api.review(base.batch,actions).total,after);
    assert.equal(api.review(base.batch,actions.concat(actions.map(()=>undo))).total,guess);
  }
});
