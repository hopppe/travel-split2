// Run: npx tsx src/lib/receipt/parse.test.ts
import assert from 'node:assert/strict';

import { buildRows, parseReceipt } from './parse';

const cases: { name: string; rows: string[]; expect: (r: ReturnType<typeof parseReceipt>) => void }[] = [
  {
    name: 'US restaurant with tax and tip',
    rows: [
      "JOE'S DINER",
      '123 Main St, Springfield',
      'Tel (555) 123-4567',
      '12/14/2026 7:45 PM   Table 12',
      'Server: Anna   Guests: 3',
      '2 Burger Deluxe   25.98',
      'Caesar Salad   11.50',
      'Fries   4.25',
      '3 x Coke   8.97',
      'Subtotal   50.70',
      'Sales Tax 8.25%   4.18',
      'Tip   9.00',
      'TOTAL   $63.88',
      'VISA ****1234   63.88',
      'Thank you!',
    ],
    expect: (r) => {
      assert.equal(r.merchant, "JOE'S DINER");
      assert.equal(r.items.length, 4);
      assert.deepEqual(r.items[0], { name: 'Burger Deluxe', qty: 2, price: 25.98 });
      assert.equal(r.items[3].qty, 3);
      assert.equal(r.subtotal, 50.7);
      assert.equal(r.tax, 4.18);
      assert.equal(r.tip, 9);
      assert.equal(r.total, 63.88);
      assert.equal(r.balanced, true);
      assert.equal(r.date?.getMonth(), 11);
      assert.equal(r.currency, 'USD');
    },
  },
  {
    name: 'Saudi cafe with VAT and Arabic labels',
    rows: [
      'Brew92 Coffee',
      'الرقم الضريبي 300012345600003',
      '2026-12-10 09:12',
      'Spanish Latte   18.00',
      'Croissant   14.50',
      'Flat White   16.00',
      'المجموع الفرعي   48.50',
      'ضريبة القيمة المضافة 15%   7.28',
      'الإجمالي   55.78 ر.س',
      'مدى   55.78',
    ],
    expect: (r) => {
      assert.equal(r.merchant, 'Brew92 Coffee');
      assert.equal(r.items.length, 3);
      assert.equal(r.tax, 7.28);
      assert.equal(r.total, 55.78);
      assert.equal(r.balanced, true);
      assert.equal(r.currency, 'SAR');
    },
  },
  {
    name: 'European comma decimals, VAT included',
    rows: ['Café Central', '15.12.2026', 'Cappuccino   3,80', 'Apfelstrudel   5,40', 'Mineralwasser   2,90', 'Summe   12,10 €', 'MwSt 10% incl.   1,10', 'Bar   20,00', 'Rückgeld   7,90'],
    expect: (r) => {
      assert.equal(r.items.length, 3);
      assert.equal(r.items[0].price, 3.8);
      assert.equal(r.total, 12.1);
      assert.equal(r.tax, null);
      assert.equal(r.balanced, true);
      assert.equal(r.currency, 'EUR');
    },
  },
  {
    name: 'Grocery with discount and two-line item',
    rows: [
      'FRESH MART',
      'BANANAS',
      '1.2 lb @ 0.59/lb   0.71',
      'MILK 2%   3.49',
      'BREAD   2.99',
      'COUPON SAVINGS   -1.00',
      'SUBTOTAL   6.19',
      'TAX   0.00',
      'TOTAL   6.19',
      'CASH   10.00',
      'CHANGE   3.81',
    ],
    expect: (r) => {
      assert.equal(r.items.length, 3, JSON.stringify(r.items));
      assert.equal(r.discount, 1);
      assert.equal(r.total, 6.19);
      assert.equal(r.balanced, true);
    },
  },
  {
    name: 'Tip guide lines are ignored',
    rows: ['Taco Spot', 'Tacos   12.00', 'Total   12.00', '18% = 2.16', '20% = 2.40'],
    expect: (r) => {
      assert.equal(r.items.length, 1);
      assert.equal(r.tip, null);
      assert.equal(r.total, 12);
    },
  },
  {
    name: 'Japanese yen integer prices',
    rows: ['ラーメン屋 Ichiran', 'Ramen   980', 'Egg   150', 'Beer   600', 'Total   1,730', 'Cash   2,000'],
    expect: (r) => {
      assert.equal(r.items.length, 3);
      assert.equal(r.total, 1730);
      assert.equal(r.balanced, true);
    },
  },
];

let failed = 0;
for (const c of cases) {
  try {
    c.expect(parseReceipt(c.rows));
    console.log('ok  ', c.name);
  } catch (e: any) {
    failed++;
    console.log('FAIL', c.name, '\n   ', e.message);
    console.log(JSON.stringify(parseReceipt(c.rows), null, 1).slice(0, 1500));
  }
}

// row building from positioned lines (names and prices as separate OCR blocks)
const rows = buildRows([
  { text: 'Pizza', x: 10, y: 100, w: 60, h: 20 },
  { text: 'Salad', x: 10, y: 130, w: 60, h: 20 },
  { text: '14.00', x: 300, y: 103, w: 50, h: 20 },
  { text: '9.50', x: 300, y: 131, w: 40, h: 20 },
]);
try {
  assert.deepEqual(rows, ['Pizza   14.00', 'Salad   9.50']);
  console.log('ok   buildRows');
} catch (e: any) {
  failed++;
  console.log('FAIL buildRows', e.message);
}
process.exit(failed ? 1 : 0);
