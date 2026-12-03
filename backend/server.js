require("dotenv").config();

const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const multer = require("multer");
const nodemailer = require("nodemailer");
const fs = require("fs");
const path = require("path");

const Post = require("./models/posts");
const Form = require("./models/formdb");
const About = require("./models/about");
const Testi = require("./models/testimonials");
const Blog = require("./models/blog");
const Admin = require("./models/admin");
const { signToken, requireAuth } = require("./middleware/auth");
const { uploadImage, deleteImage } = require("./utils/cloudinary");

const app = express();

// CORS setup
const defaultOrigins = [
  "https://maisoninfratech.in",
  "https://www.maisoninfratech.in",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
  "http://localhost:3000",
];
const configuredOrigins = (process.env.FRONTEND_URL || "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const corsOptions =
  configuredOrigins.length > 0
    ? {
        origin(origin, callback) {
          if (!origin || configuredOrigins.includes(origin) || defaultOrigins.includes(origin)) {
            return callback(null, true);
          }
          return callback(new Error("Not allowed by CORS"));
        },
        credentials: true,
      }
    : { origin: true, credentials: true };

app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Lightweight health endpoints
app.get("/health", (req, res) => {
  res.status(200).send("ok");
});

app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

// Legacy local uploads static serving (for any older filename-based assets) + memory upload for Cloudinary
const uploadsDir = path.join(__dirname, "uploads");
if (fs.existsSync(uploadsDir)) {
  app.use("/uploads", express.static(uploadsDir));
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function toArray(val) {
  if (val === undefined || val === null) return [];
  return Array.isArray(val) ? val : [val];
}

// Database connection
mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/maison", {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

// Email transporter
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: process.env.EMAIL_PORT,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// ============================================= Public API ============================================

app.get("/api/home", async (req, res) => {
  try {
    const posts = await Post.find({ state: true }).sort({ signature: -1 });
    const aboutData = await About.find({});
    const aboutImages = aboutData.map((data) => data.image);
    res.json({ posts, aboutImages });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/projects", async (req, res) => {
  try {
    const { query, category, type } = req.query;

    if (query !== undefined || category !== undefined) {
      const searchCriteria = {};
      if (category && category !== "all") {
        searchCriteria.type = category;
      }
      if (query) {
        searchCriteria.$or = [
          { title: { $regex: query, $options: "i" } },
          { content: { $regex: query, $options: "i" } },
        ];
      }
      const posts = await Post.find(searchCriteria);
      return res.json({ posts, noResults: posts.length === 0 });
    }

    if (type) {
      const posts = await Post.find({ type, state: true }).sort({ signature: -1 });
      return res.json({ posts, noResults: false });
    }

    const posts = await Post.find({ state: true }).sort({ signature: -1 });
    res.json({ posts, noResults: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/projects/:postId", async (req, res) => {
  try {
    const post = await Post.findOne({ _id: req.params.postId });
    if (!post) {
      return res.status(404).json({ error: "Post not found" });
    }

    const similarProjects = await Post.aggregate([
      { $match: { type: post.type, _id: { $ne: post._id }, state: true } },
      { $sample: { size: 3 } },
    ]);
    const recentProjects = await Post.find({ state: true })
      .sort({ createdAt: -1 })
      .limit(3);

    res.json({ post, similarProjects, recentProjects });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/about", async (req, res) => {
  try {
    const aboutData = await About.find({});
    const images = aboutData.map((data) => data.image);
    res.json({ images });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/blogs", async (req, res) => {
  try {
    const blogs = await Blog.find({}).sort({ createdAt: -1 });
    res.json({ blogs });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/blogs/:blogId", async (req, res) => {
  try {
    const blog = await Blog.findOne({ _id: req.params.blogId });
    if (!blog) {
      return res.status(404).json({ error: "Blog not found" });
    }

    const similarBlogs = await Blog.aggregate([{ $sample: { size: 3 } }]);
    const recentBlogs = await Blog.find({}).sort({ createdAt: -1 }).limit(3);

    res.json({ blog, similarBlogs, recentBlogs });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/contact", async (req, res) => {
  try {
    const { name, email, contactnumber, message } = req.body;
    const formSubmission = new Form({
      name,
      email,
      Number: contactnumber,
      message,
    });
    await formSubmission.save();

    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: "testmail@maisoninfratech.in",
      subject: "Form Submission from your website",
      text: `Name: ${name}\nEmail: ${email}\nContact Number: ${contactnumber}\nMessage: ${message}`,
    };

    transporter.sendMail(mailOptions, (error) => {
      if (error) {
        console.error(error);
        return res.status(500).json({ error: "Internal Server Error" });
      }
      res.status(200).json({ success: true });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// ============================================= Auth API ==============================================

app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    const foundUser = await Admin.findOne({ email: username });
    if (foundUser && foundUser.password === password) {
      const token = signToken({ email: foundUser.email });
      return res.status(200).json({ token, email: foundUser.email });
    }
    res.status(401).json({ error: "Incorrect email or password" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/auth/verify", requireAuth, (req, res) => {
  res.status(200).json({ authenticated: true, email: req.admin.email });
});

// ============================================= Admin API =============================================

// About images
app.get("/api/admin/about-images", requireAuth, async (req, res) => {
  try {
    const images = await About.find({}).exec();
    res.json({ images });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/about-images", requireAuth, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please upload an image." });
    }
    const imageUrl = await uploadImage(req.file, "about");
    const aboutData = new About({ image: imageUrl });
    const saved = await aboutData.save();
    res.status(201).json({ image: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Internal Server Error" });
  }
});

app.delete("/api/admin/about-images/:imageId", requireAuth, async (req, res) => {
  try {
    const deleted = await About.findByIdAndDelete(req.params.imageId);
    if (deleted && deleted.image) {
      await deleteImage(deleted.image, uploadsDir);
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Projects
app.get("/api/admin/projects", requireAuth, async (req, res) => {
  try {
    const posts = await Post.find({}).sort({ signature: -1 });
    res.json({ posts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/admin/projects/:projectId", requireAuth, async (req, res) => {
  try {
    const project = await Post.findOne({ _id: req.params.projectId });
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json({ project });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/projects", requireAuth, upload.array("image", 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: "Please upload at least one image." });
    }

    const {
      title,
      author,
      content,
      Lspec,
      youtube,
      mapV,
      mapH,
      type,
      metatitle,
      metades,
    } = req.body;

    const specifications = toArray(
      req.body.specifications !== undefined ? req.body.specifications : req.body["specifications[]"]
    );
    const features = toArray(
      req.body.features !== undefined ? req.body.features : req.body["features[]"]
    );
    const imageUrls = await Promise.all(req.files.map((file) => uploadImage(file, "projects")));

    const highestPost = await Post.findOne({}, {}, { sort: { signature: -1 } }).exec();
    const highestSignature = highestPost ? highestPost.signature || 0 : 0;

    const post = new Post({
      title,
      author,
      content,
      specifications,
      Lspec,
      features,
      youtube,
      mapV,
      mapH,
      type,
      metatitle,
      metades,
      signature: highestSignature + 1,
      images: imageUrls,
    });

    const saved = await post.save();
    res.status(201).json({ project: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Internal Server Error" });
  }
});

app.put("/api/admin/projects/:projectId", requireAuth, upload.array("image", 10), async (req, res) => {
  try {
    const projectId = req.params.projectId;
    const updatedData = { ...req.body };
    delete updatedData["specifications[]"];
    delete updatedData["features[]"];
    delete updatedData["existingImages[]"];

    if (req.files && req.files.length > 0) {
      updatedData.images = await Promise.all(req.files.map((file) => uploadImage(file, "projects")));
    } else {
      const existingImages = toArray(
        req.body.existingImages !== undefined ? req.body.existingImages : req.body["existingImages[]"]
      );
      if (existingImages.length > 0) {
        updatedData.images = existingImages;
      }
    }

    const rawSpecs = toArray(
      req.body.specifications !== undefined ? req.body.specifications : req.body["specifications[]"]
    );
    updatedData.specifications = rawSpecs.filter(
      (spec) => typeof spec === "string" && spec.trim() !== ""
    );

    const rawFeatures = toArray(
      req.body.features !== undefined ? req.body.features : req.body["features[]"]
    );
    if (rawFeatures.length > 0) {
      updatedData.features = rawFeatures.filter(
        (feat) => typeof feat === "string" && feat.trim() !== ""
      );
    }

    const updatedProject = await Post.findOneAndUpdate({ _id: projectId }, updatedData, {
      new: true,
    });
    if (!updatedProject) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json({ project: updatedProject });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/projects/:postId/make-top", requireAuth, async (req, res) => {
  try {
    await Post.findByIdAndUpdate(req.params.postId, { $inc: { signature: 1 } });
    res.status(200).json({ message: "Post signature incremented successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/projects/:postId/list", requireAuth, async (req, res) => {
  try {
    const project = await Post.findByIdAndUpdate(req.params.postId, { state: true });
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json({ message: "Project listed successfully" });
  } catch (err) {
    console.error("Error listing project:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/projects/:postId/delist", requireAuth, async (req, res) => {
  try {
    const project = await Post.findByIdAndUpdate(req.params.postId, { state: false });
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json({ message: "Project delisted successfully" });
  } catch (err) {
    console.error("Error delisting project:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/projects/:projectId/delete", requireAuth, async (req, res) => {
  try {
    const { email, password } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin || password !== admin.password) {
      return res
        .status(400)
        .json({ error: "Incorrect email or password. Project not deleted." });
    }

    const deletedProject = await Post.findByIdAndDelete(req.params.projectId);
    if (!deletedProject) {
      return res.status(404).json({ error: "Project not found" });
    }

    if (Array.isArray(deletedProject.images)) {
      await Promise.all(deletedProject.images.map((image) => deleteImage(image, uploadsDir)));
    }

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Mails / Form submissions
app.get("/api/admin/mails", requireAuth, async (req, res) => {
  try {
    const mails = await Form.find({}).sort({ timestamp: -1 });
    res.json({ mails });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/admin/mails/:id", requireAuth, async (req, res) => {
  try {
    const form = await Form.findById(req.params.id);
    if (!form) {
      return res.status(404).json({ error: "Something went Wrong please try again later" });
    }
    res.json({ form });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/mails/:mailId/delete", requireAuth, async (req, res) => {
  try {
    const { email, password } = req.body;
    const admin = await Admin.findOne({ email });
    if (!admin || password !== admin.password) {
      return res
        .status(400)
        .json({ error: "Incorrect email or password. Mail not deleted." });
    }

    const deletedMail = await Form.findByIdAndDelete(req.params.mailId);
    if (!deletedMail) {
      return res.status(404).json({ error: "Mail not found" });
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Testimonials
app.get("/api/admin/testimonials", requireAuth, async (req, res) => {
  try {
    const testimonials = await Testi.find();
    res.json({ testimonials });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/admin/testimonials/:id", requireAuth, async (req, res) => {
  try {
    const testimonial = await Testi.findById(req.params.id);
    if (!testimonial) {
      return res.status(404).json({ error: "Testimonial not found" });
    }
    res.json({ testimonial });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/testimonials", requireAuth, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please upload the image" });
    }
    const { name, designation, company, message } = req.body;
    const imageUrl = await uploadImage(req.file, "testimonials");
    const testimonial = await Testi.create({
      name,
      Designation: designation,
      image: imageUrl,
      company,
      message,
    });
    res.status(201).json({ testimonial });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Server error" });
  }
});

app.put("/api/admin/testimonials/:id", requireAuth, upload.single("image"), async (req, res) => {
  try {
    const { name, designation, company, message, state } = req.body;
    const updateFields = {
      name,
      Designation: designation,
      company,
      message,
      state: state === true || state === "true" || state === "1" || state === 1,
    };
    if (req.file) {
      updateFields.image = await uploadImage(req.file, "testimonials");
    }

    const testimonial = await Testi.findByIdAndUpdate(req.params.id, updateFields, {
      new: true,
    });
    if (!testimonial) {
      return res.status(404).json({ error: "Testimonial not found" });
    }
    res.status(200).json({ testimonial });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Internal Server Error" });
  }
});

app.delete("/api/admin/testimonials/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await Testi.findByIdAndDelete(req.params.id);
    if (deleted && deleted.image) {
      await deleteImage(deleted.image, uploadsDir);
    }
    res.json({ message: "Testimonial deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.put("/api/admin/testimonials/:id/list", requireAuth, async (req, res) => {
  try {
    const updatedTestimonial = await Testi.findByIdAndUpdate(
      req.params.id,
      { state: true },
      { new: true }
    );
    res.json(updatedTestimonial);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.put("/api/admin/testimonials/:id/delist", requireAuth, async (req, res) => {
  try {
    const updatedTestimonial = await Testi.findByIdAndUpdate(
      req.params.id,
      { state: false },
      { new: true }
    );
    res.json(updatedTestimonial);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// Blogs
app.get("/api/admin/blogs", requireAuth, async (req, res) => {
  try {
    const blogs = await Blog.find({}).sort({ createdAt: -1 });
    res.json({ blogs });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.get("/api/admin/blogs/:blogId", requireAuth, async (req, res) => {
  try {
    const blog = await Blog.findOne({ _id: req.params.blogId });
    if (!blog) {
      return res.status(404).json({ error: "Blog not found" });
    }
    res.json({ blog });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

app.post("/api/admin/blogs", requireAuth, upload.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please upload an image." });
    }
    const { title, youtube } = req.body;
    const headings = toArray(
      req.body.headings !== undefined ? req.body.headings : req.body["headings[]"]
    );
    const content = toArray(
      req.body.content !== undefined ? req.body.content : req.body["content[]"]
    );

    const imageUrl = await uploadImage(req.file, "blogs");

    const blog = new Blog({
      title,
      content,
      youtube,
      headings,
      image: imageUrl,
    });
    const saved = await blog.save();
    res.status(201).json({ blog: saved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Internal Server Error" });
  }
});

app.put("/api/admin/blogs/:blogId", requireAuth, upload.single("image"), async (req, res) => {
  try {
    const { title, youtube, existingImage } = req.body;
    const headings = toArray(
      req.body.headings !== undefined ? req.body.headings : req.body["headings[]"]
    );
    const content = toArray(
      req.body.content !== undefined ? req.body.content : req.body["content[]"]
    );

    const updatedData = {
      title,
      youtube,
      headings,
      content,
    };

    if (req.file) {
      updatedData.image = await uploadImage(req.file, "blogs");
    } else if (existingImage) {
      updatedData.image = existingImage;
    }

    const updatedBlog = await Blog.findOneAndUpdate({ _id: req.params.blogId }, updatedData, {
      new: true,
    });
    if (!updatedBlog) {
      return res.status(404).json({ error: "Blog not found" });
    }
    res.json({ blog: updatedBlog });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Internal Server Error" });
  }
});

app.delete("/api/admin/blogs/:blogId", requireAuth, async (req, res) => {
  try {
    const deletedBlog = await Blog.findByIdAndDelete(req.params.blogId);
    if (!deletedBlog) {
      return res.status(404).json({ error: "Blog not found" });
    }
    if (deletedBlog.image) {
      await deleteImage(deletedBlog.image, uploadsDir);
    }
    res.status(200).json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Backend server started on port ${PORT}`);
  });
}

module.exports = app;
