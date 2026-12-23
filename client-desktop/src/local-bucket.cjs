const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
function localBucket(root) {
  function file(key) {
    if (typeof key !== 'string' || !/^lubricentros\/[0-9a-f-]{36}\/(?:cover|profile|products\/[0-9a-f-]{36})\/[0-9a-f-]{36}\.webp$/i.test(key)) throw new Error('Imagen inválida');
    return path.join(root, ...key.split('/'));
  }
  return {
    async putImage(owner, category, buffer) {
      const key = `lubricentros/${owner}/${category}/${randomUUID()}.webp`;
      const target = file(key);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, buffer, { flag: 'wx' });
      return key;
    },
    async getImage(key) { try { return await fs.readFile(file(key)); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } },
    async removeImage(key) { if (key) await fs.rm(file(key), { force: true }); },
    close() {},
  };
}
module.exports = { localBucket };
