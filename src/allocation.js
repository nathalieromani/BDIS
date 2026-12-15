// Condition assignment: randomly ordered blocks of five, per stream (research / test).
// Must run inside a BEGIN IMMEDIATE transaction so simultaneous starts cannot take the same slot.
import { randomInt } from 'node:crypto';
import { CONDITIONS } from './config.js';
import { now } from './db.js';

function shuffled() {
  const a = [...CONDITIONS];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function allocate(db, stream, sessionId, chosenCondition = null) {
  if (chosenCondition) {
    if (stream !== 'test') throw new Error('Only test sessions may choose a condition');
    if (!CONDITIONS.includes(chosenCondition)) throw new Error('Unknown condition');
    db.prepare("INSERT INTO allocations (stream, condition, method, session_id, created_at, assigned_at) VALUES ('test', ?, 'chosen', ?, ?, ?)")
      .run(chosenCondition, sessionId, now(), now());
    return { condition: chosenCondition, block: null, position: null };
  }
  let slot = db.prepare("SELECT * FROM allocations WHERE stream = ? AND method = 'block' AND session_id IS NULL ORDER BY block_number, position LIMIT 1").get(stream);
  if (!slot) {
    const { b } = db.prepare("SELECT COALESCE(MAX(block_number), 0) AS b FROM allocations WHERE stream = ? AND method = 'block'").get(stream);
    const ins = db.prepare("INSERT INTO allocations (stream, block_number, position, condition, method, created_at) VALUES (?, ?, ?, ?, 'block', ?)");
    shuffled().forEach((c, i) => ins.run(stream, b + 1, i + 1, c, now()));
    slot = db.prepare("SELECT * FROM allocations WHERE stream = ? AND method = 'block' AND session_id IS NULL ORDER BY block_number, position LIMIT 1").get(stream);
  }
  db.prepare('UPDATE allocations SET session_id = ?, assigned_at = ? WHERE id = ? AND session_id IS NULL').run(sessionId, now(), slot.id);
  return { condition: slot.condition, block: slot.block_number, position: slot.position };
}
