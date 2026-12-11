// Crea un administrador o restablece su contraseña.
// Uso: npm run create-admin -- email@ivgrowth.com "Nombre"
// La contraseña se genera y se muestra una sola vez en la consola.
import { db } from '../src/db.js';
import { hashPassword, randomPassword } from '../src/auth.js';

const [email, name = 'Administrador'] = process.argv.slice(2);
if (!email || !email.includes('@')) {
  console.error('Uso: npm run create-admin -- email@ivgrowth.com "Nombre"');
  process.exit(1);
}
const password = randomPassword();
db.prepare(`INSERT INTO users(email, name, role, password_hash) VALUES(?, ?, 'admin', ?)
  ON CONFLICT(email) DO UPDATE SET role = 'admin', active = 1, password_hash = excluded.password_hash`)
  .run(email.trim().toLowerCase(), name, hashPassword(password));
console.log(`Administrador ${email} listo. Contraseña: ${password}`);
