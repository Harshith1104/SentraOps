/* global db */
db.createUser({
  user: "sentraops_demo",
  pwd: process.env.DEMO_MONGO_PASSWORD,
  roles: [{ role: "readWrite", db: "sentraops_demo" }],
});
