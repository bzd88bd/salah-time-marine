
const CACHE_NAME = "salah-time-marine-v1.8.0";

const APP_FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./adhan.umd.min.js",
    "./manifest.json"
];

// Optional offline timezone database.
// File will be added in the next step.
const OPTIONAL_FILES = [
    "./tz-lookup.js"
];


/* ================================================
   INSTALL
================================================ */

self.addEventListener("install", event => {

    event.waitUntil(

        caches.open(CACHE_NAME)

            .then(async cache => {

                // Required application files
                await cache.addAll(APP_FILES);

                // Optional timezone database
                for (const file of OPTIONAL_FILES) {

                    try {

                        await cache.add(file);

                        console.log(
                            "Offline timezone database cached:",
                            file
                        );

                    } catch (error) {

                        console.warn(
                            "Optional file not available yet:",
                            file
                        );

                    }

                }

            })

            .then(() => self.skipWaiting())

    );

});


/* ================================================
   ACTIVATE
================================================ */

self.addEventListener("activate", event => {

    event.waitUntil(

        caches.keys()

            .then(names => {

                return Promise.all(

                    names

                        .filter(name =>
                            name.startsWith(
                                "salah-time-marine-"
                            ) &&
                            name !== CACHE_NAME
                        )

                        .map(name =>
                            caches.delete(name)
                        )

                );

            })

            .then(() => self.clients.claim())

    );

});


/* ================================================
   FETCH
================================================ */

self.addEventListener("fetch", event => {

    if (event.request.method !== "GET") {
        return;
    }


    // Navigation requests
    if (event.request.mode === "navigate") {

        event.respondWith(

            fetch(event.request)

                .catch(() =>
                    caches.match("./index.html")
                )

        );

        return;

    }


    // Application files and timezone database
    event.respondWith(

        caches.match(event.request)

            .then(cachedResponse => {

                if (cachedResponse) {
                    return cachedResponse;
                }

                return fetch(event.request);

            })

    );

});
