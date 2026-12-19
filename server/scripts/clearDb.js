const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

// Load env relative to script directory
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const clearDatabase = async () => {
  if (process.env.NODE_ENV === 'production') {
    console.error('Error: Refusing to clear database in production mode (NODE_ENV=production)');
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
    console.log('Connecting to database...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected!');

    const collections = await mongoose.connection.db.collections();

    for (const collection of collections) {
      console.log(`Clearing collection: ${collection.collectionName}...`);
      await collection.deleteMany({});
    }

    console.log('✅ Database cleared successfully!');
  } catch (err) {
    console.error('❌ Error clearing database:', err.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
};

clearDatabase();
