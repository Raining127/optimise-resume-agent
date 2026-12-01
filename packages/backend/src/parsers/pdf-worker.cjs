'use strict';

const fs = require('node:fs');

async function run() {
  const [, , pdfParseEntry, filePath] = process.argv;
  if (!pdfParseEntry || !filePath) {
    throw new Error('缺少 pdf-parse 入口路径或待解析文件路径');
  }

  const pdfParse = require(pdfParseEntry);
  const buffer = fs.readFileSync(filePath);
  const data = await pdfParse(buffer);
  process.stdout.write(JSON.stringify({ text: String(data.text ?? '').trim() }));
}

run().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(message);
  process.exitCode = 1;
});
