// Creates the protected owner account and prints the link used to choose a password.
// Run it again with the same address to get a new link, for example after forgetting the password.
// npm run create-owner -- --email you@example.com --name "Your Name" [--lang fr]
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { schemas } from '@shared';
import { connectDb } from '../src/config/db';
import { User, type UserDoc } from '../src/models';
import { accessLink } from '../src/modules/auth/sessions';

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, lang: { type: 'string', default: 'fr' } } });
const input = schemas.createAccount.safeParse({ email: values.email ?? '', displayName: values.name ?? '', locale: values.lang });
if (!input.success) { console.error('Usage: npm run create-owner -- --email you@example.com --name "Your Name" [--lang ar|fr]'); process.exit(1); }
await connectDb();
let owner = (await User.findOne({ isOwner: true })) as UserDoc | null;
if (owner && owner.email !== input.data.email) { console.error('The owner account already exists with another address.'); process.exit(1); }
if (!owner) {
  if (await User.exists({ email: input.data.email })) { console.error('This email already has an account. Use another address.'); process.exit(1); }
  owner = (await User.create({ ...input.data, role: 'admin', isOwner: true, approvalStatus: 'approved' } as never)) as unknown as UserDoc;
}
const link = await accessLink(owner._id, owner.activatedAt ? 'reset' : 'invite');
console.log(`\nOpen this link to choose the owner's password. It works once; do not share it.\n\n${link}\n`);
await mongoose.disconnect();
