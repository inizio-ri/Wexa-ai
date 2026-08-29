/**
 * Seed script for Ariadne.
 *
 * Generates a realistic dataset for a digital-lending platform: a large body of
 * ordinary customers (each with their own unique device, phone, card, bank
 * account, address and a loan or two) plus a handful of planted fraud rings.
 *
 * A ring is a cluster of synthetic identities that REUSE strong identifiers —
 * a shared mule bank account they all cash out to, a couple of shared devices,
 * sometimes a burner phone or a shared flat. Each identity on its own looks
 * unremarkable; only the shared identifiers reveal the ring.
 *
 * The generator is seeded (deterministic) so everyone loads the same dataset.
 * All writes are parameterised UNWIND batches — no string-built Cypher.
 *
 *   npm run seed            (from the project root)
 */
import { config } from '../src/config.js';
import { write, verifyConnectivity, closeDriver, describeDriverError } from '../src/db/driver.js';
import { CONSTRAINTS, WIPE } from '../src/queries/cypher.js';

// --- Deterministic PRNG (mulberry32) ---------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20260828);
const rand = () => rng();
const randInt = (min, max) => Math.floor(rand() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;
function sample(arr, k) {
  const copy = [...arr];
  const out = [];
  while (out.length < k && copy.length) out.push(copy.splice(Math.floor(rand() * copy.length), 1)[0]);
  return out;
}

// --- Reference data ---------------------------------------------------------
const FIRST = ['Aarav','Isabella','Liam','Mei','Omar','Sofia','Noah','Ava','Ethan','Priya','Lucas','Chloe','Mateo','Yara','Hana','Ravi','Elena','Kofi','Nadia','Diego','Amara','Jonas','Leila','Tariq','Freya','Kenji','Zara','Marco','Ingrid','Sam','Aditya','Bianca','Caleb','Dalia','Emre','Fatima','Grace','Hugo','Ines','Jamal','Keira','Lena','Milan','Nina','Oscar','Paula','Quinn','Rosa','Sami','Tomas'];
const LAST = ['Sharma','Rossi','Chen','Okafor','Haddad','Novak','Kim','Silva','Muller','Patel','Costa','Nguyen','Ahmed','Johansson','Ivanov','Dubois','Santos','Cohen','Reyes','Fischer','Larsson','Yilmaz','Kowalski','Mbeki','Tanaka','Popov','Andersen','Moreau','Rahman','Bianchi','Delgado','Berg','Kaur','Osei','Vargas','Wagner','Petrov','Lindqvist','Farah','Molnar'];
const CITIES = [
  ['London','GB'], ['Manchester','GB'], ['Dublin','IE'], ['Berlin','DE'], ['Munich','DE'],
  ['Paris','FR'], ['Lyon','FR'], ['Madrid','ES'], ['Milan','IT'], ['Amsterdam','NL'],
  ['Lisbon','PT'], ['Warsaw','PL'], ['Stockholm','SE'], ['Toronto','CA'], ['Austin','US'],
];
const STREETS = ['Oak','Maple','Cedar','Birch','Elm','Kings','Queens','High','Mill','Station','Church','Market','Bridge','Park','Garden'];
const STREET_TYPE = ['St','Rd','Ave','Ln','Way','Cl'];
const OS = ['Android 14','Android 13','iOS 17','iOS 18','Windows 11','macOS 14'];
const DEVICE_KIND = ['mobile','mobile','mobile','desktop']; // mostly mobile
const CARD_BRAND = ['Visa','Mastercard','Amex'];
const LOAN_STATUS = ['approved','disbursed','pending','rejected'];
const EMAIL_DOMAINS = ['gmail.com','outlook.com','proton.me','yahoo.com','icloud.com'];

const BASE_MS = Date.UTC(2026, 7, 28); // 2026-08-28, matches project "today"
const dayISO = (daysAgo) => new Date(BASE_MS - daysAgo * 86400000).toISOString().slice(0, 10);

// --- ID helpers -------------------------------------------------------------
let custSeq = 0;
const nextCustId = () => `C${String(++custSeq).padStart(6, '0')}`;
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

function personName() {
  return `${pick(FIRST)} ${pick(LAST)}`;
}
function emailFor(name, salt) {
  return `${slug(name)}${salt}@${pick(EMAIL_DOMAINS)}`;
}
function phoneNumber() {
  return `+44 7${randInt(100, 999)} ${randInt(100, 999)}${randInt(100, 999)}`;
}
function addressNode() {
  const [city, country] = pick(CITIES);
  return {
    id: `ADDR-${randInt(100000, 999999)}-${custSeq}`,
    line: `${randInt(1, 240)} ${pick(STREETS)} ${pick(STREET_TYPE)}`,
    city,
    country,
  };
}

// --- Accumulators -----------------------------------------------------------
const customers = [];
const emails = [];
const phones = [];
const addresses = [];
const devices = [];
const cards = [];
const banks = [];
const ips = [];
const loans = [];

function addLoan(cid, { high = false } = {}) {
  const amount = high ? randInt(6000, 42000) : randInt(500, 14000);
  loans.push({
    cid,
    id: `L-${cid}-${randInt(1000, 9999)}`,
    amount,
    status: high ? pick(['approved', 'disbursed', 'disbursed', 'pending']) : pick(LOAN_STATUS),
    appliedAt: dayISO(randInt(1, 700)),
  });
}

// --- Legitimate customer ----------------------------------------------------
function makeLegit() {
  const id = nextCustId();
  const name = personName();
  const [city, country] = pick(CITIES);
  customers.push({ id, name, status: 'active', country, signupDate: dayISO(randInt(1, 730)) });
  emails.push({ cid: id, address: emailFor(name, randInt(1, 9999)) });
  phones.push({ cid: id, number: phoneNumber() });
  const addr = addressNode();
  addresses.push({ cid: id, ...addr });
  devices.push({ cid: id, id: `DV-${slug(name)}-${randInt(1000, 9999)}`, kind: pick(DEVICE_KIND), os: pick(OS) });
  cards.push({ cid: id, id: `CARD-${randInt(10, 99)}${custSeq}`, last4: String(randInt(1000, 9999)), brand: pick(CARD_BRAND) });
  banks.push({ cid: id, id: `BANK-${randInt(10000000, 99999999)}`, number: `GB${randInt(10, 99)} ${randInt(1000, 9999)} ${randInt(1000, 9999)}` });
  ips.push({ cid: id, address: `${randInt(2, 223)}.${randInt(0, 255)}.${randInt(0, 255)}.${randInt(1, 254)}` });
  const nLoans = chance(0.7) ? randInt(1, 2) : 0;
  for (let i = 0; i < nLoans; i++) addLoan(id);
}

// --- Fraud ring -------------------------------------------------------------
function makeRing(r) {
  const size = randInt(3, 9);
  const memberIds = [];

  // Shared "spine": one mule bank account every member cashes out to.
  const muleBank = { id: `BANK-RING${r}-${randInt(1000, 9999)}`, number: `GB99 RING ${String(r).padStart(2, '0')}${randInt(10, 99)}` };
  // A small pool of shared devices reused across the ring.
  const sharedDevices = Array.from({ length: randInt(1, 2) }, (_, i) => ({
    id: `DV-RING${r}-${i}-${randInt(1000, 9999)}`,
    kind: pick(DEVICE_KIND),
    os: pick(OS),
  }));
  const hasSharedCard = chance(0.5);
  const sharedCard = { id: `CARD-RING${r}-${randInt(1000, 9999)}`, last4: String(randInt(1000, 9999)), brand: pick(CARD_BRAND) };
  const hasBurner = chance(0.5);
  const burner = phoneNumber();
  const hasSharedFlat = chance(0.6);
  const [fCity, fCountry] = pick(CITIES);
  const sharedFlat = { id: `ADDR-RING${r}-${randInt(1000, 9999)}`, line: `${randInt(1, 90)} ${pick(STREETS)} ${pick(STREET_TYPE)}`, city: fCity, country: fCountry };
  const sharedIp = `10.${r}.${randInt(0, 255)}.${randInt(1, 254)}`;

  for (let m = 0; m < size; m++) {
    const id = nextCustId();
    memberIds.push(id);
    const name = personName();
    // ~40% flagged, ~20% blocked, ~40% still active (not yet caught).
    const roll = rand();
    const status = roll < 0.4 ? 'flagged' : roll < 0.6 ? 'blocked' : 'active';
    customers.push({ id, name, status, country: fCountry, signupDate: dayISO(randInt(1, 120)) });

    // Distinct-looking identity details.
    emails.push({ cid: id, address: emailFor(name, randInt(1, 9999)) });

    // Strong shared links.
    banks.push({ cid: id, ...muleBank }); // everyone -> mule bank (connects the ring)
    const dev = pick(sharedDevices);
    devices.push({ cid: id, ...dev });
    if (chance(0.5)) devices.push({ cid: id, id: `DV-${slug(name)}-${randInt(1000, 9999)}`, kind: pick(DEVICE_KIND), os: pick(OS) }); // also a personal device
    if (hasSharedCard && chance(0.7)) cards.push({ cid: id, ...sharedCard });
    else cards.push({ cid: id, id: `CARD-${randInt(10, 99)}${custSeq}`, last4: String(randInt(1000, 9999)), brand: pick(CARD_BRAND) });
    if (hasBurner && chance(0.6)) phones.push({ cid: id, number: burner });
    else phones.push({ cid: id, number: phoneNumber() });

    // Weak shared links (context only).
    if (hasSharedFlat && chance(0.7)) addresses.push({ cid: id, ...sharedFlat });
    else addresses.push({ cid: id, ...addressNode() });
    ips.push({ cid: id, address: chance(0.6) ? sharedIp : `${randInt(2, 223)}.${randInt(0, 255)}.${randInt(0, 255)}.${randInt(1, 254)}` });

    // Rings take out bigger loans.
    const nLoans = randInt(1, 2);
    for (let i = 0; i < nLoans; i++) addLoan(id, { high: true });
  }
  return { r, size, memberIds };
}

// --- Write helpers ----------------------------------------------------------
const CHUNK = 500;
async function batch(label, rows, cypher) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await write(cypher, { rows: rows.slice(i, i + CHUNK) });
  }
  console.log(`  · ${label}: ${rows.length}`);
}

const Q = {
  customers: `UNWIND $rows AS r MERGE (c:Customer {id:r.id})
              SET c.name=r.name, c.status=r.status, c.country=r.country, c.signupDate=r.signupDate`,
  emails: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
           MERGE (e:Email {address:r.address}) MERGE (c)-[:HAS_EMAIL]->(e)`,
  phones: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
           MERGE (p:Phone {number:r.number}) MERGE (c)-[:HAS_PHONE]->(p)`,
  addresses: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
              MERGE (a:Address {id:r.id}) SET a.line=r.line, a.city=r.city, a.country=r.country
              MERGE (c)-[:LIVES_AT]->(a)`,
  devices: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
            MERGE (d:Device {id:r.id}) SET d.kind=r.kind, d.os=r.os
            MERGE (c)-[:USED_DEVICE]->(d)`,
  cards: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
          MERGE (k:Card {id:r.id}) SET k.last4=r.last4, k.brand=r.brand
          MERGE (c)-[:PAID_WITH]->(k)`,
  banks: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
          MERGE (b:BankAccount {id:r.id}) SET b.number=r.number
          MERGE (c)-[:PAYOUT_TO]->(b)`,
  ips: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
        MERGE (i:Ip {address:r.address}) MERGE (c)-[:LOGGED_IN_FROM]->(i)`,
  loans: `UNWIND $rows AS r MATCH (c:Customer {id:r.cid})
          MERGE (l:Loan {id:r.id}) SET l.amount=r.amount, l.status=r.status, l.appliedAt=r.appliedAt
          MERGE (c)-[:APPLIED_FOR]->(l)`,
};

// --- Main -------------------------------------------------------------------
async function main() {
  console.log('\nAriadne seed\n============');
  const conn = await verifyConnectivity();
  if (!conn.ok) {
    console.error(`\n  Cannot reach the database: ${conn.error}`);
    console.error('  Check your .env (NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD) and that the instance is running.\n');
    process.exitCode = 1;
    return;
  }
  console.log(`  Connected to ${conn.address} (Bolt v${conn.version}).`);

  console.log('\n  Applying constraints…');
  for (const c of CONSTRAINTS) await write(c);

  console.log('  Clearing existing data…');
  await write(WIPE);

  // Decide ring sizes first so total customers ≈ SEED_CUSTOMERS.
  const ringCount = Math.max(1, config.seed.rings);
  const rings = [];
  console.log(`\n  Generating ${ringCount} fraud rings…`);
  for (let r = 1; r <= ringCount; r++) rings.push(makeRing(r));
  const ringMembers = customers.length;

  const legitTarget = Math.max(0, config.seed.customers - ringMembers);
  console.log(`  Generating ${legitTarget} legitimate customers…`);
  for (let i = 0; i < legitTarget; i++) makeLegit();

  console.log(`\n  Writing ${customers.length} customers and their identifiers…`);
  await batch('customers', customers, Q.customers);
  await batch('emails', emails, Q.emails);
  await batch('phones', phones, Q.phones);
  await batch('addresses', addresses, Q.addresses);
  await batch('devices', devices, Q.devices);
  await batch('cards', cards, Q.cards);
  await batch('bank accounts', banks, Q.banks);
  await batch('login IPs', ips, Q.ips);
  await batch('loans', loans, Q.loans);

  const totalExposure = loans.reduce((s, l) => s + l.amount, 0);
  console.log('\nDone.');
  console.log('-----');
  console.log(`  Customers:        ${customers.length}  (${ringMembers} in ${ringCount} rings)`);
  console.log(`  Loans:            ${loans.length}  (£${totalExposure.toLocaleString()} total)`);
  console.log(`  Largest ring:     ${Math.max(...rings.map((r) => r.size))} members`);
  console.log('\n  Open the app and try investigating one of these ring members:');
  console.log(`    ${rings[0].memberIds.slice(0, 3).join(', ')}\n`);
}

main()
  .catch((err) => {
    console.error('\nSeed failed:', describeDriverError(err));
    process.exitCode = 1;
  })
  .finally(closeDriver);
