const mongoose = require("mongoose");
require("dotenv").config();

const adminSchema = new mongoose.Schema({
  email: String,
  password: String,
});

const Admin = mongoose.model("Admin", adminSchema);

const username = "Admin@maison.in";
const password = "Admin@2231M";

mongoose.connect(process.env.MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
})
.then(async () => {
  console.log("Connected to MongoDB");

  try {
    const existingAdmin = await Admin.findOne({ email: username });
    if (existingAdmin) {
      console.log("Admin user already exists.");
    } else {
      const newAdmin = new Admin({
        email: username,
        password: password,
      });
      await newAdmin.save();
      console.log("Admin user created successfully.");
    }
  } catch (err) {
    console.error("Error creating admin:", err);
  } finally {
    mongoose.disconnect();
  }
})
.catch((err) => {
  console.error("Database connection error:", err);
});
