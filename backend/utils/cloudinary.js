const fs = require("fs");
const path = require("path");
const cloudinary = require("cloudinary").v2;

function configureCloudinary() {
  if (
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  ) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    return true;
  }

  if (process.env.CLOUDINARY_URL) {
    cloudinary.config({ secure: true });
    return true;
  }

  return false;
}

function uploadImage(file, folder = "general") {
  if (!configureCloudinary()) {
    return Promise.reject(
      new Error(
        "Cloudinary is not configured. Set CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET."
      )
    );
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `maisoninfratech/${folder}`,
        resource_type: "image",
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    stream.end(file.buffer);
  });
}

function extractPublicId(imageUrl) {
  try {
    const pathname = new URL(imageUrl).pathname;
    const match = pathname.match(/\/upload\/(?:[^/]+\/)*?(?:v\d+\/)?(maisoninfratech\/.+)\.[a-zA-Z0-9]+$/);
    if (match) return match[1];
    const generic = pathname.match(/\/upload\/(?:v\d+\/)?(.+)\.[a-zA-Z0-9]+$/);
    return generic ? generic[1] : null;
  } catch {
    return null;
  }
}

async function deleteImage(imageRef, fallbackDir = null) {
  if (!imageRef) return;

  if (String(imageRef).startsWith("http")) {
    if (configureCloudinary() && String(imageRef).includes("res.cloudinary.com")) {
      const publicId = extractPublicId(imageRef);
      if (publicId) {
        try {
          await cloudinary.uploader.destroy(publicId);
        } catch (err) {
          console.error("Cloudinary delete error:", err);
        }
      }
    }
    return;
  }

  if (fallbackDir) {
    const filePath = path.join(fallbackDir, imageRef);
    fs.unlink(filePath, (err) => {
      if (err && err.code !== "ENOENT") {
        console.error(err);
      }
    });
  }
}

module.exports = {
  configureCloudinary,
  uploadImage,
  extractPublicId,
  deleteImage,
};
