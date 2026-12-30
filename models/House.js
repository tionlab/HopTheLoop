const mongoose = require('mongoose');

const houseSchema = new mongoose.Schema({
  ownerId: { type: String, required: true, unique: true },
  furniture: [{ code: String, x: Number, y: Number }],
});

module.exports = mongoose.model('House', houseSchema);
