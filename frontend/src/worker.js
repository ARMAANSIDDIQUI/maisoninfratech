import { renderView } from "./generated-views/index.js";

const COOKIE_NAME = "maison_admin_token";
const DEFAULT_BACKEND_URL = "https://maisoninfratech.onrender.com";

function getBackendUrl(env) {
  return (env?.BACKEND_URL || DEFAULT_BACKEND_URL).replace(/\/+$/, "");
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function redirect(location, status = 302, extraHeaders = {}) {
  return new Response(null, {
    status,
    headers: {
      Location: location,
      ...extraHeaders,
    },
  });
}

function noCacheHeaders() {
  return {
    "Cache-Control": "no-cache, no-store, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  };
}

function getToken(request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function makeAuthCookie(token, isHttps) {
  const attrs = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

function clearAuthCookie(isHttps) {
  const attrs = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isHttps) attrs.push("Secure");
  return attrs.join("; ");
}

async function apiFetch(env, apiPath, options = {}, token = null) {
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(`${getBackendUrl(env)}${apiPath}`, {
    ...options,
    headers,
  });
}

async function forwardMultipart(request, env, apiPath, method, token) {
  const body = await request.arrayBuffer();
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  if (contentType) {
    headers.set("content-type", contentType);
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(`${getBackendUrl(env)}${apiPath}`, {
    method,
    headers,
    body,
  });
}

async function parseForm(request) {
  const text = await request.text();
  const params = new URLSearchParams(text);
  const obj = {};
  for (const [key, value] of params.entries()) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      if (Array.isArray(obj[key])) {
        obj[key].push(value);
      } else {
        obj[key] = [obj[key], value];
      }
    } else {
      obj[key] = value;
    }
  }
  return obj;
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function verifyAdminToken(env, token) {
  if (!token) return false;
  const res = await apiFetch(env, "/api/auth/verify", { method: "GET" }, token);
  return res.ok;
}

function unauthorizedRedirect(isHttps) {
  return redirect("/login", 302, {
    "Set-Cookie": clearAuthCookie(isHttps),
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();
    const isHttps = url.protocol === "https:";

    try {
      // Health check
      if (method === "GET" && pathname === "/health") {
        return new Response("ok", {
          status: 200,
          headers: { "content-type": "text/plain; charset=utf-8" },
        });
      }

      // Proxy legacy uploaded media from backend (or redirect direct URLs)
      if (method === "GET" && pathname.startsWith("/uploads/")) {
        const rest = pathname.slice("/uploads/".length);
        if (rest.startsWith("http://") || rest.startsWith("https://")) {
          return redirect(rest, 302);
        }
        const upstream = await fetch(`${getBackendUrl(env)}${pathname}`);
        if (!upstream.ok) {
          return new Response("Not Found", { status: upstream.status });
        }
        const headers = new Headers(upstream.headers);
        headers.set("Cache-Control", "public, max-age=86400");
        return new Response(upstream.body, {
          status: upstream.status,
          headers,
        });
      }

      // ======================================= Public Routes =======================================

      if (method === "GET" && pathname === "/") {
        const res = await apiFetch(env, "/api/home");
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("index", {
            posts: data.posts || [],
            images: undefined,
            aboutImages: data.aboutImages || [],
          })
        );
      }

      if (method === "GET" && pathname === "/projects") {
        const res = await apiFetch(env, "/api/projects");
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(renderView("projects", { posts: data.posts || [] }));
      }

      if (method === "GET" && pathname === "/projects/commercial") {
        const res = await apiFetch(env, "/api/projects?type=Commercial");
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(renderView("projects", { posts: data.posts || [] }));
      }

      if (method === "GET" && pathname === "/projects/residential") {
        const res = await apiFetch(env, "/api/projects?type=Residential");
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(renderView("projects", { posts: data.posts || [] }));
      }

      if (method === "GET" && pathname === "/projects/search") {
        const query = url.searchParams.get("query") || "";
        const category = url.searchParams.get("category") || "all";
        const qs = new URLSearchParams({ query, category }).toString();
        const res = await apiFetch(env, `/api/projects?${qs}`);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("projects", {
            posts: data.posts || [],
            noResults: Boolean(data.noResults),
          })
        );
      }

      if (method === "GET" && pathname.startsWith("/posts/")) {
        const postId = pathname.slice("/posts/".length);
        if (postId && !postId.includes("/")) {
          const res = await apiFetch(env, `/api/projects/${encodeURIComponent(postId)}`);
          if (res.status === 404) {
            return htmlResponse(renderView("error", { message: "Post not found" }), 404);
          }
          if (!res.ok) {
            return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
          }
          const data = await res.json();
          const post = data.post;
          return htmlResponse(
            renderView("post", {
              title: post.title,
              author: post.author,
              date: post.createdAt ? new Date(post.createdAt).toDateString() : "",
              content: post.content,
              images: post.images || [],
              specifications: post.specifications || [],
              Lspec: post.Lspec,
              youtube: post.youtube,
              maplati: post.mapV,
              maplongi: post.mapH,
              type: post.type,
              features: post.features || [],
              metatitle: post.metatitle,
              metades: post.metades,
              similarProjects: data.similarProjects || [],
              recentProjects: data.recentProjects || [],
            })
          );
        }
      }

      if (method === "GET" && pathname === "/about") {
        const res = await apiFetch(env, "/api/about");
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(renderView("about", { images: data.images || [] }));
      }

      if (method === "GET" && pathname === "/blogs") {
        const res = await apiFetch(env, "/api/blogs");
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(renderView("blogs", { blogs: data.blogs || [] }));
      }

      if (method === "GET" && pathname.startsWith("/blogs/")) {
        const blogId = pathname.slice("/blogs/".length);
        if (blogId && !blogId.includes("/")) {
          const res = await apiFetch(env, `/api/blogs/${encodeURIComponent(blogId)}`);
          if (res.status === 404) {
            return htmlResponse(renderView("error", { message: "Blog not found" }), 404);
          }
          if (!res.ok) {
            return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
          }
          const data = await res.json();
          const blog = data.blog;
          return htmlResponse(
            renderView("blog", {
              title: blog.title,
              date: blog.createdAt ? new Date(blog.createdAt).toDateString() : "",
              headings: blog.headings || [],
              content: blog.content || [],
              image: blog.image,
              youtube: blog.youtube,
              similarBlogs: data.similarBlogs || [],
              recentBlogs: data.recentBlogs || [],
            })
          );
        }
      }

      if (method === "POST" && pathname === "/processform") {
        const formBody = await parseForm(request);
        const res = await apiFetch(env, "/api/contact", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(formBody),
        });
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        return htmlResponse(renderView("success"));
      }

      // ======================================= Auth Routes =========================================

      if (method === "GET" && pathname === "/login") {
        const token = getToken(request);
        if (token && (await verifyAdminToken(env, token))) {
          return redirect("/dasboard", 302, noCacheHeaders());
        }
        return htmlResponse(renderView("login", { error: null }), 200, noCacheHeaders());
      }

      if (method === "POST" && pathname === "/login") {
        const { username, password } = await parseForm(request);
        const res = await apiFetch(env, "/api/auth/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
        const data = await safeJson(res);
        if (res.ok && data?.token) {
          return redirect("/dasboard", 302, {
            "Set-Cookie": makeAuthCookie(data.token, isHttps),
          });
        }
        if (res.status === 401) {
          return htmlResponse(
            renderView("login", { error: data?.error || "Incorrect email or password" }),
            401
          );
        }
        return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
      }

      if (method === "POST" && pathname === "/logout") {
        return redirect("/login", 302, {
          "Set-Cookie": clearAuthCookie(isHttps),
        });
      }

      // ======================================= Admin Routes ========================================

      const token = getToken(request);

      if (method === "GET" && pathname === "/dasboard") {
        if (!(await verifyAdminToken(env, token))) {
          return unauthorizedRedirect(isHttps);
        }
        return htmlResponse(renderView("dasboard", { page: "dashboard" }));
      }

      if (method === "GET" && pathname === "/compose") {
        if (!(await verifyAdminToken(env, token))) {
          return unauthorizedRedirect(isHttps);
        }
        return htmlResponse(renderView("compose", { page: "compose" }), 200, noCacheHeaders());
      }

      if (method === "POST" && pathname === "/compose") {
        if (!token) return redirect("/login");
        const res = await forwardMultipart(request, env, "/api/admin/projects", "POST", token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          const data = await safeJson(res);
          return htmlResponse(
            renderView("error", { message: data?.error || "Internal Server Error" }),
            res.status
          );
        }
        return redirect("/");
      }

      if (method === "GET" && pathname === "/edit-projects") {
        if (!token) return redirect("/login");
        const res = await apiFetch(env, "/api/admin/projects", {}, token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("edit-projects", { posts: data.posts || [], page: "edit-projects" })
        );
      }

      if (method === "GET" && pathname.startsWith("/edit/")) {
        const projectId = pathname.slice("/edit/".length);
        if (projectId && !projectId.includes("/")) {
          if (!token) return redirect("/login");
          const res = await apiFetch(
            env,
            `/api/admin/projects/${encodeURIComponent(projectId)}`,
            {},
            token
          );
          if (res.status === 401) return unauthorizedRedirect(isHttps);
          if (res.status === 404) {
            return htmlResponse(renderView("error", { message: "Project not found" }), 404);
          }
          if (!res.ok) {
            return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
          }
          const data = await res.json();
          return htmlResponse(
            renderView("edit-project", { project: data.project, page: "edit-projects" })
          );
        }
      }

      if (method === "POST" && pathname.startsWith("/update/")) {
        const projectId = pathname.slice("/update/".length);
        if (projectId && !projectId.includes("/")) {
          if (!token) return redirect("/login");
          const res = await forwardMultipart(
            request,
            env,
            `/api/admin/projects/${encodeURIComponent(projectId)}`,
            "PUT",
            token
          );
          if (res.status === 401) return unauthorizedRedirect(isHttps);
          if (!res.ok) {
            const data = await safeJson(res);
            return htmlResponse(
              renderView("error", { message: data?.error || "Project not found" }),
              res.status
            );
          }
          return redirect("/projects");
        }
      }

      if (method === "POST" && pathname.startsWith("/makeTop/")) {
        const postId = pathname.slice("/makeTop/".length);
        if (!token) return new Response("Unauthorized", { status: 401 });
        const res = await apiFetch(
          env,
          `/api/admin/projects/${encodeURIComponent(postId)}/make-top`,
          { method: "POST" },
          token
        );
        const text = await res.text();
        return new Response(text, { status: res.status });
      }

      if (method === "POST" && pathname.startsWith("/listProject/")) {
        const postId = pathname.slice("/listProject/".length);
        if (!token) return new Response("Unauthorized", { status: 401 });
        const res = await apiFetch(
          env,
          `/api/admin/projects/${encodeURIComponent(postId)}/list`,
          { method: "POST" },
          token
        );
        const text = await res.text();
        return new Response(text, { status: res.status });
      }

      if (method === "POST" && pathname.startsWith("/delistProject/")) {
        const postId = pathname.slice("/delistProject/".length);
        if (!token) return new Response("Unauthorized", { status: 401 });
        const res = await apiFetch(
          env,
          `/api/admin/projects/${encodeURIComponent(postId)}/delist`,
          { method: "POST" },
          token
        );
        const text = await res.text();
        return new Response(text, { status: res.status });
      }

      if (method === "GET" && pathname === "/delete-projects") {
        if (!token) return redirect("/login");
        const res = await apiFetch(env, "/api/admin/projects", {}, token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("delete-projects", { posts: data.posts || [], page: "delete-projects" })
        );
      }

      if (method === "POST" && pathname.startsWith("/delete/")) {
        const projectId = pathname.slice("/delete/".length);
        if (projectId && !projectId.includes("/")) {
          if (!token) return redirect("/login");
          const { email, password } = await parseForm(request);
          const res = await apiFetch(
            env,
            `/api/admin/projects/${encodeURIComponent(projectId)}/delete`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ email, password }),
            },
            token
          );
          if (res.status === 401) return unauthorizedRedirect(isHttps);
          if (!res.ok) {
            const data = await safeJson(res);
            return htmlResponse(
              renderView("error", {
                message: data?.error || "Incorrect email or password. Project not deleted.",
              }),
              res.status
            );
          }
          return redirect("/delete-projects");
        }
      }

      if (method === "GET" && pathname === "/mails") {
        if (!token) return redirect("/login");
        const res = await apiFetch(env, "/api/admin/mails", {}, token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        const mails = (data.mails || []).map((mail) => ({
          ...mail,
          timestamp: mail.timestamp ? new Date(mail.timestamp) : new Date(),
        }));
        return htmlResponse(renderView("mails", { mails, page: "mails" }));
      }

      if (method === "GET" && pathname.startsWith("/mails/")) {
        const id = pathname.slice("/mails/".length);
        if (id && !id.includes("/")) {
          if (!token) return redirect("/login");
          const res = await apiFetch(env, `/api/admin/mails/${encodeURIComponent(id)}`, {}, token);
          if (res.status === 401) return unauthorizedRedirect(isHttps);
          if (res.status === 404) {
            return htmlResponse(
              renderView("error", { message: "Something went Wrong please try again later" }),
              404
            );
          }
          if (!res.ok) {
            return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
          }
          const data = await res.json();
          const form = {
            ...data.form,
            timestamp: data.form?.timestamp ? new Date(data.form.timestamp) : new Date(),
          };
          return htmlResponse(renderView("mails-details", { form, page: "mails" }));
        }
      }

      if (method === "POST" && pathname.startsWith("/remove/")) {
        const mailId = pathname.slice("/remove/".length);
        if (mailId && !mailId.includes("/")) {
          if (!token) return redirect("/login");
          const { email, password } = await parseForm(request);
          const res = await apiFetch(
            env,
            `/api/admin/mails/${encodeURIComponent(mailId)}/delete`,
            {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ email, password }),
            },
            token
          );
          if (res.status === 401) return unauthorizedRedirect(isHttps);
          if (!res.ok) {
            const data = await safeJson(res);
            return htmlResponse(
              renderView("error", {
                message: data?.error || "Incorrect email or password. Mail not deleted.",
              }),
              res.status
            );
          }
          return redirect("/mails");
        }
      }

      if (method === "GET" && pathname === "/upload-about-images") {
        if (!token) return redirect("/login");
        const res = await apiFetch(env, "/api/admin/about-images", {}, token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("upload-about-images", {
            images: data.images || [],
            page: "about-images",
          })
        );
      }

      if (method === "POST" && pathname === "/upload-about-image") {
        if (!token) return redirect("/login");
        const res = await forwardMultipart(request, env, "/api/admin/about-images", "POST", token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          const data = await safeJson(res);
          return htmlResponse(
            renderView("error", { message: data?.error || "Please upload an image." }),
            res.status
          );
        }
        return redirect("/upload-about-images");
      }

      if (method === "POST" && pathname.startsWith("/delete-about-image/")) {
        const imageId = pathname.slice("/delete-about-image/".length);
        if (!token) return redirect("/login");
        const res = await apiFetch(
          env,
          `/api/admin/about-images/${encodeURIComponent(imageId)}`,
          { method: "DELETE" },
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        return redirect("/upload-about-images");
      }

      if (method === "GET" && pathname === "/testimonials") {
        if (!token) return redirect("/login");
        const res = await apiFetch(env, "/api/admin/testimonials", {}, token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("testilist", {
            testimonials: data.testimonials || [],
            page: "testimonials",
          })
        );
      }

      if (method === "GET" && pathname === "/addtestimonial") {
        if (!(await verifyAdminToken(env, token))) {
          return unauthorizedRedirect(isHttps);
        }
        return htmlResponse(renderView("addtesti", { page: "testimonials" }));
      }

      if (method === "POST" && pathname === "/add-testimonial") {
        if (!token) return redirect("/login");
        const res = await forwardMultipart(
          request,
          env,
          "/api/admin/testimonials",
          "POST",
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          const data = await safeJson(res);
          return htmlResponse(
            renderView("error", { message: data?.error || "Please upload the image" }),
            res.status
          );
        }
        return redirect("/testimonials");
      }

      if (method === "GET" && pathname.startsWith("/edit-testimonial/")) {
        const id = pathname.slice("/edit-testimonial/".length);
        if (!token) return redirect("/login");
        const res = await apiFetch(
          env,
          `/api/admin/testimonials/${encodeURIComponent(id)}`,
          {},
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), res.status);
        }
        const data = await res.json();
        return htmlResponse(
          renderView("edittesti", {
            testimonial: data.testimonial,
            page: "testimonials",
          })
        );
      }

      if (method === "POST" && pathname.startsWith("/edit-testimonial/")) {
        const id = pathname.slice("/edit-testimonial/".length);
        if (!token) return redirect("/login");
        const res = await forwardMultipart(
          request,
          env,
          `/api/admin/testimonials/${encodeURIComponent(id)}`,
          "PUT",
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), res.status);
        }
        return redirect("/testimonials");
      }

      if (method === "DELETE" && pathname.startsWith("/delete-testimonial/")) {
        const id = pathname.slice("/delete-testimonial/".length);
        if (!token) return new Response("Unauthorized", { status: 401 });
        const res = await apiFetch(
          env,
          `/api/admin/testimonials/${encodeURIComponent(id)}`,
          { method: "DELETE" },
          token
        );
        const text = await res.text();
        return new Response(text, { status: res.status });
      }

      if (method === "PUT" && pathname.startsWith("/list-testimonial/")) {
        const id = pathname.slice("/list-testimonial/".length);
        if (!token) return new Response("Unauthorized", { status: 401 });
        const res = await apiFetch(
          env,
          `/api/admin/testimonials/${encodeURIComponent(id)}/list`,
          { method: "PUT" },
          token
        );
        const text = await res.text();
        return new Response(text, {
          status: res.status,
          headers: { "content-type": "application/json" },
        });
      }

      if (method === "PUT" && pathname.startsWith("/delist-testimonial/")) {
        const id = pathname.slice("/delist-testimonial/".length);
        if (!token) return new Response("Unauthorized", { status: 401 });
        const res = await apiFetch(
          env,
          `/api/admin/testimonials/${encodeURIComponent(id)}/delist`,
          { method: "PUT" },
          token
        );
        const text = await res.text();
        return new Response(text, {
          status: res.status,
          headers: { "content-type": "application/json" },
        });
      }

      if (method === "GET" && pathname === "/blog-list") {
        if (!token) return redirect("/login");
        const res = await apiFetch(env, "/api/admin/blogs", {}, token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        const blogs = (data.blogs || []).map((blog) => ({
          ...blog,
          createdAt: blog.createdAt ? new Date(blog.createdAt) : new Date(),
        }));
        return htmlResponse(renderView("blog-list", { blogs, page: "blogs" }));
      }

      if (method === "GET" && pathname === "/add-blog") {
        if (!(await verifyAdminToken(env, token))) {
          return unauthorizedRedirect(isHttps);
        }
        return htmlResponse(renderView("add-blog", { page: "blogs" }));
      }

      if (method === "POST" && pathname === "/compose-blog") {
        if (!token) return redirect("/login");
        const res = await forwardMultipart(request, env, "/api/admin/blogs", "POST", token);
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          const data = await safeJson(res);
          return htmlResponse(
            renderView("error", { message: data?.error || "Internal Server Error" }),
            res.status
          );
        }
        return redirect("/dasboard");
      }

      if (method === "GET" && pathname.startsWith("/edit-blog/")) {
        const blogId = pathname.slice("/edit-blog/".length);
        if (!token) return redirect("/login");
        const res = await apiFetch(
          env,
          `/api/admin/blogs/${encodeURIComponent(blogId)}`,
          {},
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (res.status === 404) {
          return htmlResponse(renderView("error", { message: "Blog not found" }), 404);
        }
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
        }
        const data = await res.json();
        return htmlResponse(renderView("edit-blog", { blog: data.blog, page: "blogs" }));
      }

      if (method === "POST" && pathname.startsWith("/update-blog/")) {
        const blogId = pathname.slice("/update-blog/".length);
        if (!token) return redirect("/login");
        const res = await forwardMultipart(
          request,
          env,
          `/api/admin/blogs/${encodeURIComponent(blogId)}`,
          "PUT",
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        if (!res.ok) {
          return htmlResponse(renderView("error", { message: "Blog not found" }), res.status);
        }
        return redirect(`/blogs/${encodeURIComponent(blogId)}`);
      }

      if (method === "POST" && pathname.startsWith("/delete-blog/")) {
        const blogId = pathname.slice("/delete-blog/".length);
        if (!token) return redirect("/login");
        const res = await apiFetch(
          env,
          `/api/admin/blogs/${encodeURIComponent(blogId)}`,
          { method: "DELETE" },
          token
        );
        if (res.status === 401) return unauthorizedRedirect(isHttps);
        return redirect("/blog-list");
      }

      // Static assets fallback
      if (env?.ASSETS) {
        return env.ASSETS.fetch(request);
      }

      return htmlResponse(renderView("error", { message: "Page not found" }), 404);
    } catch (err) {
      console.error("Frontend worker error:", err);
      return htmlResponse(renderView("error", { message: "Internal Server Error" }), 500);
    }
  },
};
