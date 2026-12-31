// Creates the Atlas Search index used when SEARCH_PROVIDER=atlas. Atlas only.
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db';
import { Post } from '../src/models';

await connectDb();
const field = { type: 'string', analyzer: 'lucene.arabic', multi: { french: { type: 'string', analyzer: 'lucene.french' } } };
await Post.createSearchIndex({ name: 'posts', definition: { mappings: { dynamic: false, fields: { title: field, description: field } } } } as never);
console.log('Index requested. Atlas builds it in the background; check its status in the Atlas console.');
await mongoose.disconnect();
