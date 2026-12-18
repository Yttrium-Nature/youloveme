/**
 * GitHub Pages 上的一个坑：给 <img>.src 直接指远程 URL，请求会一直挂着，
 * onload / onerror 都不来（同一个地址用 fetch 却正常）。crumple 建纸要先等四张
 * 纹理图 load，于是整张纸永远建不出来。
 *
 * 这里只做一件事：在 crumple 之前，先把那四张纹理 fetch 成 blob，
 * 并让此后 new Image() 拿到这些地址时自动换成 blob URL。
 * 只命中 assets/crumple/assets/textures/*.webp，页面里别的图片一概不动。
 */
(() => {
    const NAMES = ['coffee', 'grain', 'prints', 'water'];
    const BASE = new URL('assets/crumple/assets/textures/', document.baseURI);
    const blobOf = new Map();

    const RealImage = window.Image;
    const srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');

    function Image2(...args) {
        const img = new RealImage(...args);
        Object.defineProperty(img, 'src', {
            configurable: true,
            get() {
                return srcDesc.get.call(img);
            },
            set(value) {
                let abs = value;
                try {
                    abs = new URL(value, document.baseURI).href;
                } catch {
                    // data: / blob: 之类照原样交给浏览器
                }
                srcDesc.set.call(img, blobOf.get(abs) || value);
            },
        });
        return img;
    }
    Image2.prototype = RealImage.prototype;
    window.Image = Image2;

    const jobs = NAMES.map((name) => {
        const url = new URL(`${name}.webp`, BASE).href;
        return fetch(url)
            .then((r) => (r.ok ? r.blob() : null))
            .then((blob) => {
                if (blob) blobOf.set(url, URL.createObjectURL(blob));
            })
            .catch(() => {});
    });

    // gate.js 等它（最多 3 秒）再让 crumple 建纸
    window.crumpleTextureReady = Promise.all(jobs);
})();
