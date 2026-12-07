// 我的行事曆：.ics 解析與網址檢查（純 Node，不需要伺服器；npm test 會跑）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIcs, normalizeIcalUrl, maskIcalUrl, addDays, twParts } from '../src/ical.js';

// 跟 LINE 行事曆 bot（bibi-schedule 的 buildICS）匯出的格式一樣
const BIBI = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BiBi-Schedule//ZH-TW', 'X-WR-CALNAME:BiBi 行事曆', 'X-WR-TIMEZONE:Asia/Taipei',
  'BEGIN:VEVENT', 'UID:a1@bibi-schedule', 'DTSTAMP:20261207T080000Z', 'SUMMARY:牙醫回診',
  'DESCRIPTION:記得帶健保卡', 'DTSTART;TZID=Asia/Taipei:20261220T143000', 'DTEND;TZID=Asia/Taipei:20261220T153000', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a2@bibi-schedule', 'SUMMARY:京都旅行', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261229', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:a3@bibi-schedule', 'SUMMARY:聖誕晚餐', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261225', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('bibi 匯出格式：有時間的行程、全天、跨天（DTEND 不含要減一天），依日期排序', () => {
  const ev = parseIcs(BIBI);
  assert.equal(ev.length, 3);
  assert.deepEqual(ev.map((e) => e.title), ['牙醫回診', '聖誕晚餐', '京都旅行']);
  assert.deepEqual(ev[0], {
    title: '牙醫回診', description: '記得帶健保卡', startDate: '2026-12-20', endDate: '2026-12-20',
    startTime: '14:30', endTime: '15:30', allDay: false,
  });
  assert.equal(ev[1].allDay, true);
  assert.equal(ev[1].endDate, '2026-12-24');
  assert.equal(ev[2].startDate, '2026-12-25');
  assert.equal(ev[2].endDate, '2026-12-28');
  assert.equal(ev[2].startTime, null);
});

test('UTC（Z 結尾）換成台灣時間，跨午夜會換日', () => {
  const ev = parseIcs('BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:晚上的會\nDTSTART:20261220T170000Z\nDTEND:20261220T180000Z\nEND:VEVENT\nEND:VCALENDAR');
  assert.equal(ev[0].startDate, '2026-12-21');
  assert.equal(ev[0].startTime, '01:00');
  assert.equal(ev[0].endTime, '02:00');
});

test('折行、跳脫字元（\\n \\, \\;）、沒有標題、取消的行程', () => {
  const ics = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT', 'SUMMARY:很長的標', ' 題接在下一行', 'DESCRIPTION:第一行\\n第二行\\, 逗號\\; 分號', 'DTSTART;VALUE=DATE:20270101', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20270102', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:取消了', 'STATUS:CANCELLED', 'DTSTART;VALUE=DATE:20270103', 'END:VEVENT',
    'BEGIN:VEVENT', 'SUMMARY:沒有開始時間', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const ev = parseIcs(ics);
  assert.equal(ev.length, 2);
  assert.equal(ev[0].title, '很長的標題接在下一行');
  assert.equal(ev[0].description, '第一行\n第二行, 逗號; 分號');
  assert.equal(ev[0].endDate, '2027-01-01'); // 全天沒寫 DTEND＝當天
  assert.equal(ev[1].title, '（沒有標題）');
});

test('參數值有引號裡的冒號也解析得對', () => {
  const ev = parseIcs('BEGIN:VEVENT\nSUMMARY;ALTREP="http://x/a:b":聚餐\nDTSTART;TZID="Asia/Taipei":20270105T190000\nEND:VEVENT');
  assert.equal(ev[0].title, '聚餐');
  assert.equal(ev[0].startTime, '19:00');
});

test('網址：只接受雲端函式的 https；webcal 換 https；拿掉 start／days', () => {
  const ok = 'https://exportical-asia-east1-schdule-f5cda.cloudfunctions.net/exportIcal?uid=abc&token=t-123';
  assert.equal(normalizeIcalUrl(ok), ok);
  assert.equal(normalizeIcalUrl(' ' + ok + '&start=2026-05-01&days=31 '), ok);
  assert.equal(normalizeIcalUrl(ok.replace('https://', 'webcal://')), ok);
  assert.ok(normalizeIcalUrl('https://exportical-abc123-de.a.run.app/?uid=a&token=b'));
  for (const bad of [
    'http://exportical-x.cloudfunctions.net/exportIcal?uid=a',   // 不是 https
    'https://evil.example.com/exportIcal?uid=a',                 // 別的網站
    'https://cloudfunctions.net.evil.com/x',                      // 假冒
    'https://127.0.0.1/x', 'https://[::1]/x', 'https://localhost/x',
    'https://user:pw@x.cloudfunctions.net/x',                     // 夾帶帳密
    'https://x.cloudfunctions.net:8443/x',                        // 指定埠
    'file:///etc/passwd', 'javascript:alert(1)', '', null,
  ]) assert.equal(normalizeIcalUrl(bad), null, bad);
});

test('網址：本機測試埠只放行 http://127.0.0.1:那個埠', () => {
  assert.equal(normalizeIcalUrl('http://127.0.0.1:8899/ics?uid=a&token=b'), null); // 沒開測試模式
  assert.ok(normalizeIcalUrl('http://127.0.0.1:8899/ics?uid=a&token=b', 8899));
  assert.equal(normalizeIcalUrl('http://127.0.0.1:8898/ics', 8899), null);
  assert.equal(normalizeIcalUrl('http://localhost:8899/ics', 8899), null);
});

test('遮蔽版網址：不露出 uid 和完整 token', () => {
  const m = maskIcalUrl('https://x.cloudfunctions.net/exportIcal?uid=SECRETUID123&token=0f1e2d3c-aaaa-bbbb');
  assert.ok(!m.includes('SECRETUID123'));
  assert.ok(!m.includes('0f1e2d3c'));
  assert.ok(m.includes('x.cloudfunctions.net/exportIcal'));
  assert.ok(m.endsWith('…bbbb'));
});

test('日期小工具：加減天數跨月跨年、台灣時間', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.deepEqual(twParts(Date.UTC(2026, 11, 31, 16, 5)), { date: '2027-01-01', time: '00:05' });
});
