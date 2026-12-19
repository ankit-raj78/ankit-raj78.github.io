import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../src/escape.mjs';
import { label, formatDate, formatMonth, readMinutes, sectionNumber } from '../src/format.mjs';

test('escapeHtml escapes the five special characters', () => {
  assert.equal(
    escapeHtml(`<a href="x">Tom & Jerry's</a>`),
    '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;',
  );
});

test('escapeHtml returns empty string for null and undefined, stringifies the rest', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(2026), '2026');
});

test('label wraps upper-cased text in spaced brackets', () => {
  assert.equal(label('work'), '[ WORK ]');
  assert.equal(label('Python · DuckDB'), '[ PYTHON · DUCKDB ]');
});

test('formatDate gives DD MON YYYY', () => {
  assert.equal(formatDate('2026-03-14'), '14 MAR 2026');
  assert.equal(formatDate('2025-11-02'), '02 NOV 2025');
});

test('formatMonth gives YYYY.MM from a month or a full date', () => {
  assert.equal(formatMonth('2026-03'), '2026.03');
  assert.equal(formatMonth('2026-03-14'), '2026.03');
});

test('readMinutes counts words outside tags at 200 per minute, minimum 1', () => {
  assert.equal(readMinutes('<p>' + 'word '.repeat(200) + '</p>'), 1);
  assert.equal(readMinutes('<p>' + 'word '.repeat(201) + '</p>'), 2);
  assert.equal(readMinutes(''), 1);
  assert.equal(readMinutes('<img alt="many words in here">'), 1);
});

test('sectionNumber gives the intro 00 and is two-digit', () => {
  assert.equal(sectionNumber(0), '00');
  assert.equal(sectionNumber(1), '01');
  assert.equal(sectionNumber(10), '10');
});
