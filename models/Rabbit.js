const mongoose = require('mongoose');

const rabbitSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  fur: { type: String, default: 'white' },
  level: { type: Number, default: 1 },
  exp: { type: Number, default: 0 },
  coins: { type: Number, default: 0 },
  energy: { type: Number, default: 100 },
  rank: { type: Number, default: 0 },
  map: { type: String, default: 'v_plaza' },
  x: { type: Number, default: 800 },
  y: { type: Number, default: 770 },
  main: { type: Number, default: 0 },
  active: [{ id: String, step: Number, count: Number }],
  done: [String],
  // 게시판 의뢰도 퀘스트처럼 여기 들고있음
  board: { type: Array, default: [] },
  boardAt: { type: Number, default: 0 },
  lit: [Number],
  fishbook: [String],
  bag: [{ code: String, qty: Number }],
  tools: {
    sword: { type: Number, default: 0 },
    sickle: { type: Number, default: 0 },
    rod: { type: Number, default: 0 },
    pickaxe: { type: Number, default: 0 },
    bag: { type: Number, default: 0 },
    house: { type: Number, default: 0 },
  },
  wear: { head: String, neck: String, back: String, face: String },
  stats: {
    weed: { type: Number, default: 0 },
    kill: { type: Number, default: 0 },
    fish: { type: Number, default: 0 },
    gather: { type: Number, default: 0 },
    mine: { type: Number, default: 0 },
    cook: { type: Number, default: 0 },
  },
});

module.exports = mongoose.model('Rabbit', rabbitSchema);
