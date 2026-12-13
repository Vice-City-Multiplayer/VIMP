Object.assign(process.env, {
    PORT: '7787',
    DATABASE_URL: 'sqlite::memory:',
    LOG_LEVEL: 'silent',
    LOG_PRETTY: 'false'
});
