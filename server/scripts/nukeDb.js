const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const nuke = async () => {
  if (process.env.NODE_ENV === 'production') {
    console.error('Error: Refusing to nuke database in production mode (NODE_ENV=production)');
    process.exit(1);
  }

  if (!process.argv.includes('--confirm')) {
    console.error('Error: Destructive operation aborted. Re-run with --confirm to proceed.');
    process.exit(1);
  }

  if (!process.env.MONGODB_URI) {
    console.error('Error: MONGODB_URI not found in .env');
    process.exit(1);
  }

  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected!');

    const collections = await mongoose.connection.db.collections();
    for (const collection of collections) {
      console.log(`Dropping collection: ${collection.collectionName}`);
      await collection.drop();
    }

    console.log('Database Nuked! Everything is cleared.');
  } catch (err) {
    console.error('Error nuking DB:', err.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
};

nuke();
