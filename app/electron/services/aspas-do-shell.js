const entreAspasSimples = (texto) => "'" + String(texto).replace(/'/g, "'\\''") + "'";

module.exports = { entreAspasSimples };
