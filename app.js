//jshint esversion:6

const express = require("express");
const bodyParser = require("body-parser");
const ejs = require("ejs");
const _ = require("lodash");
const mongoose = require("mongoose");
const multer = require("multer");
require("dotenv").config();
const session = require("express-session");
const MongoStore = require('connect-mongo');
const fs = require("fs");
const app = express();
const nodemailer = require('nodemailer');
const methodOverride = require("method-override");
const Post = require("./models/posts.js");
const Form = require("./models/formdb.js");
const About = require("./models/about.js");
const Testi = require("./models/testimonials.js")
const Blog = require("./models/blog.js")
const path = require("path");
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");

app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));

app.get("/health", (req, res) => {
  res.status(200).send("ok");
});

const sessionSecret = process.env.SESSION_SECRET;
app.use(
  session({
    secret: process.env.SESSION_SECRET || "default_secret_key",
    resave: false,
    saveUninitialized: true,
    store: MongoStore.create({
      mongoUrl: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/maison",
    }),
  })
);

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: process.env.EMAIL_PORT,
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

function requireAuth(req, res, next) {
  if (req.session.isAuthenticated) {
    // User is authenticated, allow them to access the route
    next();
  } else {
    // User is not authenticated, redirect them to the login page
    res.redirect("/login");
  }
}

const uploadsDir = path.join(__dirname, "public", "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadsDir); // Set the destination folder for uploaded files
  },
  filename: function (req, file, cb) {
    // Set the filename to be unique (e.g., timestamp + original name)
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  },
});

const upload = multer({ storage: storage });

mongoose.connect(process.env.MONGO_URI || "mongodb://127.0.0.1:27017/maison", {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

const adminSchema = new mongoose.Schema({
  email: String,
  password: String,
});

const Admin = new mongoose.model("Admin", adminSchema);

// ============================================= home route ============================================


app.get("/", async function (req, res) {
  try {
    // Fetch posts from the Post collection
    const posts = await Post.find({ state: true }).sort({ signature: -1 });

    // Fetch all documents from the About collection
    const aboutData = await About.find({});

    // Extract image URLs from each document in aboutData
    const aboutImages = aboutData.map((data) => data.image);

    // Render the index template and pass both posts and aboutImages
    res.render("index", {
      posts: posts,
      images: posts.images,
      aboutImages: aboutImages // Add aboutImages to the rendered data
    });
  } catch (err) {
    console.error(err);
    // Handle the error appropriately, e.g., by sending an error response
    res.status(500).send("Internal Server Error");
  }
});

// =============================== Projects route =================================================

// API endpoint for all projects
app.get("/projects", function (req, res) {
  Post.find({ state: true })
    .sort({ signature: -1 }) // Sort by signature value in descending order
    .then((posts) => {
      res.render("projects", {
        posts: posts,
        images: posts.images,
      });
    })
    .catch((err) => {
      console.log(err);
      res.status(500).send("Internal Server Error");
    });
});

// API endpoint for commercial projects
app.get("/projects/commercial", function (req, res) {
  Post.find({ type: "Commercial", state: true, })
    .sort({ signature: -1 }) // Sort by signature value in descending order
    .then((posts) => {
      res.render("projects", {
        posts: posts,
        images: posts.images,
      });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});

// API endpoint for residential projects
app.get("/projects/residential", function (req, res) {
  Post.find({ type: "Residential", state: true, })
    .sort({ signature: -1 }) // Sort by signature value in descending order
    .then((posts) => {
      res.render("projects", {
        posts: posts,
        images: posts.images,
      });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});


// ====================================about route===========================================

app.get("/about", function (req, res) {
  About.find({})
    .then(aboutData => {
      const images = aboutData.map(data => data.image); // Extract image URLs
      res.render("about", { images: images });
    })
    .catch(err => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});





app.get("/upload-about-images", requireAuth, function (req, res) {
  // Fetch all uploaded images from the About model
  About.find({}).exec()
    .then(images => {
      res.render("upload-about-images", { images: images, page: 'about-images' });
    })
    .catch(err => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});



app.post("/upload-about-image", requireAuth, upload.single("image"), function (req, res) {
  // Check if file was uploaded
  if (!req.file) {
    return res.status(400).send("Please upload an image.");
  }

  // Extract filename of the uploaded image
  const imageFilename = req.file.filename;

  // Create a new About document with the image filename
  const aboutData = new About({
    image: imageFilename,
  });

  // Save the About document
  aboutData.save()
    .then(() => {
      res.redirect("/upload-about-images"); // Redirect to the upload about image page after successful upload
    })
    .catch(err => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});





app.post("/delete-about-image/:imageId", requireAuth, function (req, res) {
  const imageId = req.params.imageId;
  // Delete the image from the About model
  About.findByIdAndRemove(imageId)
    .then(deletedImage => {
      // Redirect back to the upload page after deletion
      res.redirect("/upload-about-images");
    })
    .catch(err => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});




// ===================================================Login route======================================

app.get("/login", function (req, res) {
  res.header("Cache-Control", "no-cache, no-store, must-revalidate");
  res.header("Pragma", "no-cache");
  res.header("Expires", "0");
  if (req.session.isAuthenticated) {
    res.redirect("/dasboard"); // Redirect authenticated users to another page.
  } else {
    res.render("login");
  }
});

// app.get("/compose", requireAuth, function (req, res) {
//   // Only authenticated users can access this route
//   res.header("Cache-Control", "no-cache, no-store, must-revalidate");
//   res.header("Pragma", "no-cache");
//   res.header("Expires", "0");
//   res.render("compose");
// });
app.get("/compose", requireAuth, function (req, res) {
  // Only authenticated users can access this route
  res.header("Cache-Control", "no-cache, no-store, must-revalidate");
  res.header("Pragma", "no-cache");
  res.header("Expires", "0");
  res.render("compose", { page: 'compose' });
});

// app.post("/login", function (req, res) {
//   const username = req.body.username;
//   const password = req.body.password;

//   Admin.findOne({ email: username }).then((foundUser) => {
//     if (foundUser && foundUser.password === password) {
//       res.render("compose");
//     } else {
//   res.render("login", { error: "Incorrect email or password" });
//     }
//   }).catch((err) => {
//     console.log(err);
//     res.status(500).send("internal server error");
//   })
// });

app.post("/login", function (req, res) {
  const username = req.body.username;
  const password = req.body.password;

  Admin.findOne({ email: username })
    .then((foundUser) => {
      if (foundUser && foundUser.password === password) {
        // Set the user as authenticated
        req.session.isAuthenticated = true;
        res.render("dasboard", { page: 'dashboard' });
      } else {
        res.render("login", { error: "Incorrect email or password" });
      }
    })
    .catch((err) => {
      console.log(err);
      res.status(500).send("Internal server error");
    });
});



// app.get("/signup", function (req, res) {
//   res.render("signup");
// });

// app.post("/signup", function (req, res) {
//   const email = req.body.email;
//   const password = req.body.password;

//   // Check if the email is already registered
//   Admin.findOne({ email: email })
//       .then((foundUser) => {
//           if (foundUser) {
//               res.render("signup", { error: "Email is already registered." });
//           } else {
//               // Create a new admin user
//               const newAdmin = new Admin({
//                   email: email,
//                   password: password,
//               });

//               newAdmin
//                   .save()
//                   .then(() => {
//                       // Sign up successful, you can redirect to a login page or another appropriate page.
//                       res.redirect("/login");
//                   })
//                   .catch((err) => {
//                       console.error(err);
//                       res.status(500).send("Internal Server Error");
//                   });
//           }
//       })
//       .catch((err) => {
//           console.error(err);
//           res.status(500).send("Internal Server Error");
//       });
// });








// Add this route to your server code
app.post("/logout", function (req, res) {
  // Assuming you're using express-session
  // Destroy the user's session to log them out
  req.session.destroy(function (err) {
    if (err) {
      console.error(err);
      res.status(500).send("Internal Server Error");
    } else {
      // Redirect the user to the login page after logout
      res.redirect("/login");
    }
  });
});

// =========================================compose project route====================================================


app.post("/compose", requireAuth, upload.array("image", 10), function (req, res) {
  // Check if files were uploaded
  if (!req.files) {
    return res.status(400).send("Please upload at least one image.");
  }

  // Extract data from the request body
  const {
    title,
    author,
    content,
    specifications, // Use the "specifications" field as an array
    Lspec,
    features,
    youtube,
    mapV, // Latitude
    mapH, // Longitude
    type,
    metatitle,
    metades,
  } = req.body;

  // Store filenames of uploaded images
  const imageFilenames = req.files.map((file) => file.filename);

  // Find the highest value of signature in the database
  Post.findOne({}, {}, { sort: { 'signature': -1 } })
    .exec()
    .then((highestPost) => {
      let highestSignature = 0;
      if (highestPost) {
        highestSignature = highestPost.signature || 0;
      }

      // Increment the highest signature by 1
      const newSignature = highestSignature + 1;

      // Create a new Post document using the data and the new signature
      const post = new Post({
        title,
        author,
        content,
        specifications, // Store specifications as an array
        Lspec,
        features,
        youtube,
        mapV, // Latitude
        mapH, // Longitude
        type,
        metatitle,
        metades,
        signature: newSignature, // Assign the new signature
        images: imageFilenames, // Store filenames in the images array
      });

      // Save the new post document to the database
      return post.save();
    })
    .then(() => {
      res.redirect("/");
    })
    .catch((err) => {
      console.error(err);
      // Handle the error appropriately, e.g., by sending an error response
      res.status(500).send("Internal Server Error");
    });
});


// ...projects page route=====================================================================================

app.get("/posts/:postId", async function (req, res) {
  try {
    const requestedPostId = req.params.postId;
    const post = await Post.findOne({ _id: requestedPostId });

    if (post) {
      // Fetch three random projects of the same type
      const similarProjects = await Post.aggregate([
        { $match: { type: post.type, _id: { $ne: post._id }, state: true } },
        { $sample: { size: 3 } }
      ]);

      const recentProjects = await Post.find({ state: true }).sort({ createdAt: -1 }).limit(3);

      res.render("post", {
        title: post.title,
        author: post.author,
        date: post.createdAt.toDateString(),
        content: post.content,
        images: post.images,
        specifications: post.specifications,
        Lspec: post.Lspec,
        youtube: post.youtube,
        maplati: post.mapV,
        maplongi: post.mapH,
        type: post.type,
        features: post.features,
        metatitle: post.metatitle,
        metades: post.metades,
        similarProjects: similarProjects, // Pass the similar projects array to the template
        recentProjects: recentProjects // Pass the recent projects array to the template
      });
    } else {
      res.status(404).render("error", { message: "Post not found" });
    }
  } catch (err) {
    console.error(err);
    res.status(500).render("error", { message: "Internal Server Error" });
  }
});


// 13-10-2023 new code ===================================================

// Add this route to your Express app
app.get("/edit-projects", requireAuth, function (req, res) {
  Post.find({})
    .sort({ signature: -1 })
    .then((posts) => {
      res.render("edit-projects", {
        posts: posts,
        page: 'edit-projects'
      });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});


// Route to increment signature value of a post
app.post("/makeTop/:postId", requireAuth, (req, res) => {
  const postId = req.params.postId;
  // Find the post by ID and update its signature value
  Post.findByIdAndUpdate(postId, { $inc: { signature: 1 } })
    .then(() => {
      res.status(200).send("Post signature incremented successfully");
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});

app.post('/listProject/:postId', requireAuth, async (req, res) => {
  const postId = req.params.postId;
  try {
    // Find the project by ID and update its state to true (listed)
    const project = await Post.findByIdAndUpdate(postId, { state: true });
    if (!project) {
      return res.status(404).send('Project not found');
    }
    res.send('Project listed successfully');
  } catch (error) {
    console.error('Error listing project:', error);
    res.status(500).send('Internal Server Error');
  }
});

// Search Search-bar 
app.get('/projects/search', async (req, res) => {
  const query = req.query.query || ''; // The search term
  const category = req.query.category || 'all'; // The selected category (residential, commercial, or all)

  try {
    let searchCriteria = {};

    // Apply category filter if not 'all'
    if (category !== 'all') {
      searchCriteria.type = category;
    }

    // Apply search query filter if provided
    if (query) {
      searchCriteria.$or = [
        { title: { $regex: query, $options: 'i' } }, // Case-insensitive search in title
        { content: { $regex: query, $options: 'i' } } // Case-insensitive search in content
      ];
    }

    const posts = await Post.find(searchCriteria);

    // Determine if there are no results
    const noResults = posts.length === 0;

    // Pass a flag to the view if no results are found
    res.render('projects', { posts, noResults });
  } catch (error) {
    console.error('Error fetching search results:', error);
    res.status(500).send('Internal Server Error');
  }
});



app.post('/delistProject/:postId', requireAuth, async (req, res) => {
  const postId = req.params.postId;
  try {
    // Find the project by ID and update its state to false (delisted)
    const project = await Post.findByIdAndUpdate(postId, { state: false });
    if (!project) {
      return res.status(404).send('Project not found');
    }
    res.send('Project delisted successfully');
  } catch (error) {
    console.error('Error delisting project:', error);
    res.status(500).send('Internal Server Error');
  }
});




app.get("/edit/:projectId", requireAuth, function (req, res) {
  const projectId = req.params.projectId;
  // Fetch the project by its ID
  Post.findOne({ _id: projectId })
    .then((project) => {
      if (project) {
        res.render("edit-project", { project: project });
      } else {
        res.status(404).render("error", { message: "Project not found" });
      }
    })
    .catch((err) => {
      console.error(err);
      res.status(500).render("error", { message: "Internal Server Error" });
    });
});

app.post(
  "/update/:projectId",
  requireAuth,
  upload.array("image", 10),
  function (req, res) {
    const projectId = req.params.projectId;
    const updatedData = req.body;

    // Check if new images were uploaded
    if (req.files.length > 0) {
      updatedData.images = req.files.map((file) => file.filename);
    } else {
      // No new images uploaded, keep the existing ones
      const existingImages = req.body.existingImages;
      if (existingImages && Array.isArray(existingImages)) {
        updatedData.images = existingImages;
      }
    }

    // Handle the specifications array correctly
    updatedData.specifications = req.body.specifications.filter(
      (spec) => spec.trim() !== ""
    ); // Filter out empty specifications

    // Find and update the project by its ID
    Post.findOneAndUpdate({ _id: projectId }, updatedData, { new: true })
      .then((updatedProject) => {
        if (updatedProject) {
          res.redirect("/projects"); // Redirect to the projects page after updating
        } else {
          res.status(404).send("error", { message: "Project not found" });
        }
      })
      .catch((err) => {
        console.error(err);
        res.status(500).render("error", { message: "Internal Server Error" });
      });
  }
);

app.get("/dasboard", requireAuth, function (req, res) {
  res.render("dasboard", { page: 'dashboard' });
});

app.get("/delete-projects", requireAuth, function (req, res) {
  Post.find({})
    .sort({ signature: -1 })
    .then((posts) => {
      res.render("delete-projects", {
        posts: posts,
        page: 'delete-projects'
      });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});


// Handle the delete project request
app.post("/delete/:projectId", requireAuth, function (req, res) {
  const projectId = req.params.projectId;
  const { email, password } = req.body;

  // Find the admin user with the provided email in the database
  Admin.findOne({ email: email })
    .then((admin) => {
      if (admin && password === admin.password) {
        // Passwords match, proceed with deletion
        Post.findByIdAndRemove(projectId)
          .then((deletedProject) => {
            if (deletedProject) {
              // Delete the project's images from the server (similar to the edit route)
              deletedProject.images.forEach((image) => {
                const imagePath = `public/uploads/${image}`;
                fs.unlink(imagePath, (err) => {
                  if (err) {
                    console.error(err);
                  }
                });
              });
              // Redirect to the "delete-projects" page after deleting
              res.redirect("/delete-projects");
            } else {
              res.status(404).send("error", { message: "Project not found" });
            }
          })
          .catch((err) => {
            console.error(err);
            res.status(500).send("error", { message: "Internal Server Error" });
          });
      } else {
        // Passwords do not match, show an error message
        res
          .status(400)
          .render("error", {
            message: "Incorrect email or password. Project not deleted.",
          });
      }
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("error", { message: "Internal Server Error" });
    });
});

// ========================= form handling route======================================================

// app.post("/processform", function (req, res) {
//   // Access form data from the request body
//   const { name, email, contactnumber, message } = req.body;

//   // Create a new FormSubmission document with the form data
//   const formSubmission = new Form({
//     name,
//     email,
//     Number:contactnumber,
//     message,
//   });


//   // Save the form submission to the database
//   formSubmission
//     .save()
//     .then(() => {
//       // Form data saved successfully
//       res.render("success");
//     })
//     .catch((error) => {
//       // Handle any errors, e.g., by sending an error response
//       console.error(error);
//       res.status(500).send("Internal Server Error");
//     });
// });

app.post("/processform", function (req, res) {
  // Access form data from the request body
  const { name, email, contactnumber, message } = req.body;

  // Create a new FormSubmission document with the form data
  const formSubmission = new Form({
    name,
    email,
    Number: contactnumber,
    message,
  });

  // Save the form submission to the database
  formSubmission.save()
    .then(() => {
      // Define the email content
      const mailOptions = {
        from: process.env.EMAIL_USER,
        to: 'testmail@maisoninfratech.in', // recipient's email address
        subject: 'Form Submission from your website',
        text: `Name: ${name}\nEmail: ${email}\nContact Number: ${contactnumber}\nMessage: ${message}`
      };

      // Send the email
      transporter.sendMail(mailOptions, function (error, info) {
        if (error) {
          console.error(error);
          res.status(500).send("Internal Server Error");
        } else {
          // console.log('Email sent: ' + info.response);
          res.render("success");
        }
      });
    })
    .catch((error) => {
      // Handle any errors, e.g., by sending an error response
      console.error(error);
      res.status(500).send("Internal Server Error");
    });
});

app.get("/mails", requireAuth, function (req, res) {
  Form.find({})
    .sort({ timestamp: -1 })
    .then((mails) => {
      res.render("mails", {
        mails: mails,
        page: 'mails'
      });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});


// Define a route to display full form submission details
app.get("/mails/:id", requireAuth, function (req, res) {
  const formId = req.params.id;
  Form.findById(formId)
    .then((form) => {
      if (!form) {
        return res
          .status(400)
          .render("error", {
            message: "Something went Wrong please try again later",
          });
      }
      res.render("mails-details", { form: form, page: 'mails' });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});

// DELETE route handler for deleting a specific form submission
app.post("/remove/:mailId", requireAuth, function (req, res) {
  const mailId = req.params.mailId;
  const { email, password } = req.body;

  // Find the admin user with the provided email in the database
  Admin.findOne({ email: email })
    .then((admin) => {
      if (admin && password === admin.password) {
        // Passwords match, proceed with deletion
        Form.findByIdAndRemove(mailId)
          .then((deletedMail) => {
            if (deletedMail) {
              // Redirect to the "mails" page after deleting
              res.redirect("/mails");
            } else {
              res.status(404).send({ message: "Mail not found" });
            }
          })
          .catch((err) => {
            console.error(err);
            res.status(500).send({ message: "Internal Server Error" });
          });
      } else {
        // Passwords do not match, show an error message
        res.status(400).render("error", {
          message: "Incorrect email or password. Mail not deleted.",
        });
      }
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send({ message: "Internal Server Error" });
    });
});




app.get('/testimonials', requireAuth, async (req, res) => {
  try {
    // Fetch all testimonials from the database
    const testimonials = await Testi.find();

    // Render the testimonials page with the fetched testimonials data
    res.render('testilist', { testimonials, page: 'testimonials' });
  } catch (error) {
    console.error(error);
    res.status(500).send('Internal Server Error');
  }
});


app.get("/addtestimonial", requireAuth, (req, res) => {
  res.render("addtesti", { page: 'testimonials' })
})







app.post('/add-testimonial', requireAuth, upload.single('image'), async (req, res) => {
  try {
    // Check if file was uploaded
    if (!req.file) {
      return res.status(500).render("error", { message: "Please uplaod the image" });
    }

    // Extract filename of the uploaded image
    const imageUrl = req.file.filename; // Assuming the image path is stored in req.file.path

    // Extract other fields from the request body
    const { name, designation, company, message } = req.body;

    // Create a new testimonial with image URL
    const testimonial = await Testi.create({
      name,
      Designation: designation,
      image: imageUrl,
      company,
      message
    });

    res.status(201).redirect("/testimonials")
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

// GET endpoint to render the edit testimonial form with existing data
app.get('/edit-testimonial/:id', requireAuth, (req, res) => {
  const { id } = req.params;

  // Find the testimonial by ID
  Testi.findById(id)
    .then((testimonial) => {
      // Render the edit testimonial form with existing data
      res.render('edittesti', { testimonial, page: 'testimonials' });
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send('Internal Server Error');
    });
});



// PUT endpoint to edit a testimonial
app.post('/edit-testimonial/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  const { name, designation, company, message, state } = req.body;

  Testi.findByIdAndUpdate(id, { name, designation, company, message, state }, { new: true })
    .then((testimonials) => {
      res.status(200).redirect("/testimonials");
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send('Internal Server Error');
    });
});

// DELETE endpoint to delete a testimonial
app.delete('/delete-testimonial/:id', requireAuth, (req, res) => {
  const { id } = req.params;

  Testi.findByIdAndDelete(id)
    .then(() => {
      res.send('Testimonial deleted successfully');
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send('Internal Server Error');
    });
});
// PUT endpoint to list or delist a testimonial
// Endpoint for listing a testimonial
app.put('/list-testimonial/:id', requireAuth, (req, res) => {
  const { id } = req.params;

  Testi.findByIdAndUpdate(id, { state: 1 }, { new: true })
    .then((updatedTestimonial) => {
      res.json(updatedTestimonial);
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send('Internal Server Error');
    });
});

// Endpoint for delisting a testimonial
app.put('/delist-testimonial/:id', requireAuth, (req, res) => {
  const { id } = req.params;

  Testi.findByIdAndUpdate(id, { state: 0 }, { new: true })
    .then((updatedTestimonial) => {
      res.json(updatedTestimonial);
    })
    .catch((err) => {
      console.error(err);
      res.status(500).send('Internal Server Error');
    });
});



app.get("/blog-list", requireAuth, function (req, res) {
  Blog.find({}).sort({ createdAt: -1 })
    .then(blogs => {
      res.render("blog-list", { blogs: blogs, page: 'blogs' });
    })
    .catch(err => {
      console.error(err);
      res.status(500).send("Internal Server Error");
    });
});


app.get("/add-blog", requireAuth, function (req, res) {
  res.render("add-blog", { page: 'blogs' });
});

app.post("/compose-blog", requireAuth, upload.single("image"), function (req, res) {
  // Check if file was uploaded
  if (!req.file) {
    return res.status(400).send("Please upload an image.");
  }

  // Extract data from the request body
  const { title, headings, content, youtube } = req.body;

  // Extract filename of uploaded image
  const imageFilename = req.file.filename;

  // Create a new Blog document using the data
  const blog = new Blog({
    title,
    content,
    youtube,
    headings,
    image: imageFilename,
    createdAt: new Date(),
    updatedAt: new Date()
  });

  // Save the new blog document to the database
  blog.save()
    .then(() => {
      res.redirect("/dasboard"); // Redirect to home page after successful submission
    })
    .catch((err) => {
      console.error(err);
      // Handle the error appropriately, e.g., by sending an error response
      res.status(500).send("Internal Server Error");
    });
});


app.get("/blogs", function (req, res) {
  Blog.find({})
    .sort({ createdAt: -1 }) // Sort by signature value in descending order
    .then((blogs) => {
      res.render("blogs", {
        blogs: blogs,
      });
    })
    .catch((err) => {
      console.log(err);
      res.status(500).send("Internal Server Error");
    });
});


app.get("/blogs/:blogId", async function (req, res) {
  try {
    const requestedBlogId = req.params.blogId;
    const blog = await Blog.findOne({ _id: requestedBlogId });

    if (blog) {
      // Fetch three random blogs of the same type
      const similarBlogs = await Blog.aggregate([
        { $sample: { size: 3 } }
      ]);

      // Fetch three recent blogs
      const recentBlogs = await Blog.find({}).sort({ createdAt: -1 }).limit(3);

      res.render("blog", {
        title: blog.title,
        date: blog.createdAt.toDateString(),
        headings: blog.headings,
        content: blog.content,
        image: blog.image,
        youtube: blog.youtube,
        similarBlogs: similarBlogs, // Pass the similar blogs array to the template
        recentBlogs: recentBlogs // Pass the recent blogs array to the template
      });
    } else {
      res.status(404).render("error", { message: "Blog not found" });
    }
  } catch (err) {
    console.error(err);
    res.status(500).render("error", { message: "Internal Server Error" });
  }
});

app.get("/edit-blog/:blogId", requireAuth, function (req, res) {
  const blogId = req.params.blogId; // Corrected parameter name
  // Fetch the blog by its ID
  Blog.findOne({ _id: blogId })
    .then((blog) => {
      if (blog) {
        res.render("edit-blog", { blog: blog, page: 'blogs' }); // Updated view name
      } else {
        res.status(404).render("error", { message: "Blog not found" }); // Updated error message
      }
    })
    .catch((err) => {
      console.error(err);
      res.status(500).render("error", { message: "Internal Server Error" });
    });
});


app.post(
  "/update-blog/:blogId",
  requireAuth,
  upload.single("image"),
  function (req, res) {
    const blogId = req.params.blogId;
    const updatedData = req.body;

    // Check if a new image was uploaded
    if (req.file) {
      updatedData.image = req.file.filename;
    } else {
      // No new image uploaded, keep the existing one
      const existingImage = req.body.existingImage;
      if (existingImage) {
        updatedData.image = existingImage;
      }
    }

    // Find and update the blog by its ID
    Blog.findOneAndUpdate({ _id: blogId }, updatedData, { new: true })
      .then((updatedBlog) => {
        if (updatedBlog) {
          res.redirect("/blogs/" + blogId); // Redirect to the updated blog page
        } else {
          res.status(404).send("error", { message: "Blog not found" });
        }
      })
      .catch((err) => {
        console.error(err);
        res.status(500).render("error", { message: "Internal Server Error" });
      });
  }
);


app.post("/delete-blog/:blogId", requireAuth, async (req, res) => {
  try {
    const blogId = req.params.blogId;

    // Implement logic to verify user authentication, if required

    // Find the blog by ID and delete it
    const deletedBlog = await Blog.findByIdAndDelete(blogId);

    if (deletedBlog) {
      res.status(200).redirect("/blog-list");
    }
  } catch (error) {
    console.error(error);
    res.status(500).send("Internal Server Error");
  }
});



// dashboard route++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++

// ...

const PORT = process.env.PORT || 3000;
app.listen(PORT, function () {
  console.log(`Server started on port ${PORT}`);
});

module.exports = app;
