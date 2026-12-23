require('dotenv/config');
const readline = require('readline');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

function ask(rl, question, defaultValue = '') {
  return new Promise((resolve) => {
    const suffix = defaultValue ? ` (${defaultValue})` : '';
    rl.question(`${question}${suffix}: `, (answer) => {
      const value = answer.trim();
      resolve(value || defaultValue);
    });
  });
}

function askPassword(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    const origWrite = rl._writeToOutput;
    let muted = false;
    rl._writeToOutput = function (str) {
      if (muted && str !== '\r\n' && str !== '\n' && str !== '\r') {
        rl.output.write('*');
      } else {
        origWrite.call(rl, str);
      }
    };
    rl.question(`${question}: `, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log('\n=== Create Real SUPER_ADMIN Account (Neon DB) ===\n');
  const identifier = await ask(rl, 'College ID / Identifier', 'SA-001');
  const name = await ask(rl, 'Full Name', 'Campus Super Admin');
  const email = await ask(rl, 'Email Address', 'superadmin@campus.edu.in');
  const department = await ask(rl, 'Department', 'Administration');
  rl.close();

  const password = await askPassword('Password (min 8 chars)');
  if (!password || password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }

  const confirm = await askPassword('Confirm Password');
  if (password !== confirm) {
    throw new Error('Passwords do not match.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const existing = await prisma.user.findFirst({
    where: { OR: [{ identifier }, { email: email.toLowerCase() }] },
    select: { id: true, identifier: true, email: true },
  });

  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          identifier,
          email: email.toLowerCase(),
          name,
          department,
          passwordHash,
          role: 'SUPER_ADMIN',
          isActive: true,
          isActivated: true,
          permissions: ['*'],
        },
        select: { id: true, identifier: true, email: true, name: true, role: true, isActive: true },
      })
    : await prisma.user.create({
        data: {
          identifier,
          email: email.toLowerCase(),
          name,
          department,
          designation: 'Super Administrator',
          detail: 'Root System & RBAC Administrator',
          passwordHash,
          role: 'SUPER_ADMIN',
          isActive: true,
          isActivated: true,
          permissions: ['*'],
        },
        select: { id: true, identifier: true, email: true, name: true, role: true, isActive: true },
      });

  console.log('\nAccount ready in Neon DB:');
  console.log(JSON.stringify(user, null, 2));
  console.log(`\nSign in at http://localhost:5173 using:\n  College ID: ${user.identifier} (or ${user.email})\n  Password:   <the password you just entered>\n`);
}

main()
  .catch((error) => {
    console.error('\nFailed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
