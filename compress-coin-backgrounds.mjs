import sharp from 'sharp';
import { stat } from 'node:fs/promises';
for (const name of ['coin-challenge-classic-bg','coin-challenge-ghost','coin-challenge-gold']) {
 const input=`public/${name}.jpg`, output=`public/${name}.webp`;
 const info=await sharp(input).metadata();
 await sharp(input).webp({quality:75,effort:6}).toFile(output);
 console.log(JSON.stringify({name,width:info.width,height:info.height,before:(await stat(input)).size,after:(await stat(output)).size}));
}

