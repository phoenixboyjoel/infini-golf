import type { FastifyInstance } from 'fastify';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import type { HoleSnapshot } from '@infini-golf/shared';
import type { Context } from './context.ts';
import {fail,parse} from './context.ts';
import {z} from 'zod';
import {generateDailyCourse} from '@infini-golf/content';
import { readCourse } from './courses.ts';
import { ensureShareLink, resolveShareLink } from './links.ts';
import { isDailyHole, readDailyHole } from './daily.ts';
import {ShareImageRenderer,shareImageSvg,SHARE_IMAGE_WIDTH,SHARE_IMAGE_HEIGHT,type ShareImageCard} from './share-images.ts';
const esc = (v: unknown) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
// Keep old published hashes intact; only render the current studio name in page metadata.
const creatorDisplayName = (creator: {
    creatorId?: string;
    creatorName: string;
}) => creator.creatorId === 'studio' && creator.creatorName === 'CREATE.GOLF Studio' ? 'infini.golf Studio' : creator.creatorName;
function elevatedPartPreview(o: HoleSnapshot['objects'][number]) {
    const shape = o.partId === 'waterfall' ? `<rect x="${-(o.config.length??2.5)/2}" y="${-(o.config.width??1.8)/2}" width="${o.config.length??2.5}" height="${o.config.width??1.8}" rx=".12" fill="#79C5CB"/><path d="M-.5 0H.5M.2-.22L.5 0 .2 .22" fill="none" stroke="#F4F1E7" stroke-width=".1"/>` : o.partId === 'ramp' ? `<rect x="-.7" y="-.4" width="1.4" height=".8" rx=".1" fill="#E7B670"/><path d="M-.5 0H.5M.2-.22L.5 0 .2 .22" fill="none" stroke="#18342F" stroke-width=".09"/>`
        : o.partId === 'loop' ? `<ellipse rx=".5" ry=".8" fill="none" stroke="#EC8C52" stroke-width=".18"/><path d="M-.18 .15L0-.15 .18 .15" fill="none" stroke="#18342F" stroke-width=".08"/>`
            : o.partId === 'windmill' ? `<path d="M0-.8V.8M-.8 0H.8" stroke="#F4F1E7" stroke-width=".22"/><circle r=".2" fill="#EE765F" stroke="#18342F" stroke-width=".05"/>`
                : o.partId === 'cat' ? `<ellipse cy=".12" rx=".36" ry=".48" fill="#BD9570"/><path d="M-.3-.15L-.3-.6 0-.4 .3-.6 .3-.15Z" fill="#BD9570"/><path d="M.2 .45Q.7 .7 .65 .1" fill="none" stroke="#BD9570" stroke-width=".16"/><circle cx="-.1" cy="-.26" r=".04" fill="#18342F"/><circle cx=".1" cy="-.26" r=".04" fill="#18342F"/>` : null;
    return shape ? `<g data-part="${o.partId}" transform="translate(${o.x} ${o.y}) rotate(${o.rotation})"><title>${o.partId}${o.elevation ? ` at ${o.elevation}m` : ''}</title>${shape}</g>` : null;
}
export function thumbnail(h: HoleSnapshot,options:{maxElevationLabels?:number;includeCellTitles?:boolean}={}) {
    const colors = { fairway: '#73B76A', rough: '#54985B', sand: '#E5C88E', water: '#72C5DD', ice: '#D8EFF1' };
    const heights = new Map<number, HoleSnapshot['surfaces'][number]>();
    const cells = h.surfaces.map(s => { if (s.elevation && !heights.has(s.elevation))
        heights.set(s.elevation, s); return `<rect x="${s.x}" y="${s.y}" width="1" height="1" fill="${colors[s.kind]}" stroke="${s.elevation ? '#356649' : '#ffffff'}" stroke-opacity="${s.elevation ? '.5' : '.08'}" stroke-width="${s.elevation ? '.06' : '.03'}">${options.includeCellTitles===false?'':`<title>${s.kind} · ${s.elevation || 0}m</title>`}</rect>`; }).join('');
    const objects = h.objects.map(o => elevatedPartPreview(o) || (o.partId === 'cup' ? `<circle cx="${o.x}" cy="${o.y}" r=".3" fill="#18342F"/><path d="M${o.x} ${o.y}v-1.3l.65 .2-.65 .22" stroke="#FFF" stroke-width=".08" fill="#EE765F"/>` : o.partId === 'tee' ? `<circle cx="${o.x}" cy="${o.y}" r=".2" fill="white" stroke="#18342F" stroke-width=".05"/>` : ['rail', 'diagonal', 'gate', 'swing', 'spinner'].includes(o.partId) ? `<rect x="${o.x - (o.config.length || 1) / 2}" y="${o.y - .12}" width="${o.config.length || 1}" height=".24" rx=".08" fill="#F4F1E7" stroke="#C6AA81" stroke-width=".04" transform="rotate(${o.rotation} ${o.x} ${o.y})"/>` : `<circle cx="${o.x}" cy="${o.y}" r=".34" fill="${o.partId === 'portal' ? '#977CBA' : o.partId === 'switch' ? '#EBC765' : '#EE765F'}" stroke="#F4F1E7" stroke-width=".09"/>`)).join('');
    const markers = [...heights].slice(0,options.maxElevationLabels??Infinity).map(([height, s]) => `<g data-elevation="${height}"><rect x="${s.x + .05}" y="${s.y + .05}" width=".8" height=".35" rx=".06" fill="#18342F"/><text x="${s.x + .45}" y="${s.y + .31}" text-anchor="middle" font-family="sans-serif" font-size=".25" fill="white">${height}m</text></g>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="-1 -1 ${h.width + 2} ${h.height + 2}" role="img" aria-label="${esc(h.title)}"><rect x="-1" y="-1" width="${h.width + 2}" height="${h.height + 2}" rx="1" fill="#E8E9D7"/>${cells}${objects}${markers}</svg>`;
}
export function registerPages(app: FastifyInstance, ctx: Context) {
    const png=new ShareImageRenderer();app.addHook('onClose',async()=>png.clear());
    const versionQuery=z.object({v:z.coerce.number().int().positive().max(2147483647).optional()}).strict();
    const preview=(holes:HoleSnapshot[])=>{const images=holes.slice(0,4).map(h=>thumbnail(h,{maxElevationLabels:12,includeCellTitles:false}).replace(/<title>[\s\S]*?<\/title>/g,''));while(images.length>1&&images.reduce((sum,image)=>sum+Buffer.byteLength(image),0)>1250000)images.pop();return images;};
    const holeCard=(h:HoleSnapshot):ShareImageCard=>({title:h.title,eyebrow:'Your next little green',description:`Par ${h.par} · by ${creatorDisplayName(h)}. ${h.description}`,footer:`Hole · version ${h.version}`,previews:preview([h])});
    const rangeCard:ShareImageCard={title:'Big swings. Little joys.',eyebrow:'Meadow Range',description:'Ten driver shots. Five flower-ring targets. How many points can you land?',footer:'infini.golf/range',previews:['<svg xmlns="http://www.w3.org/2000/svg" width="500" height="450" viewBox="0 0 500 450"><rect width="500" height="450" rx="40" fill="#cadcb0"/><path d="M15 365Q240 80 485 365" fill="#b4cc94"/><g fill="#718d64" stroke-width="17"><ellipse cx="125" cy="305" rx="75" ry="37" stroke="#e9c672"/><ellipse cx="365" cy="225" rx="60" ry="30" stroke="#e0a187"/><ellipse cx="190" cy="135" rx="48" ry="24" stroke="#aaa0c6"/><ellipse cx="340" cy="80" rx="34" ry="17" stroke="#88b9b4"/><ellipse cx="145" cy="52" rx="24" ry="12" stroke="#e9bbcc"/></g><path d="M250 403Q240 120 125 305" fill="none" stroke="#fffdf4" stroke-width="4" stroke-dasharray="7 9"/><circle cx="250" cy="403" r="14" fill="#fffdf4"/><path d="M277 407l15-49 10 5-12 48" fill="#244e40"/></svg>']};
    const courseCard=async(c:Awaited<ReturnType<typeof readCourse>>):Promise<ShareImageCard>=>({title:c.title,eyebrow:'A course worth passing on',description:`${c.holes.length} holes · Par ${c.par} · by ${creatorDisplayName(c)}. ${c.description}`,footer:`${c.holes.length} holes · version ${c.version}`,previews:preview(await Promise.all(c.holes.slice(0,4).map((h:{holeId:string;version:number})=>ctx.readHole(h.holeId,h.version))))});
    const daily=async(input?:string)=>{
        const today=ctx.now().slice(0,10),date=input||today,start=Date.parse(date+'T00:00:00Z');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(start)||new Date(start).toISOString().slice(0,10)!==date||date>today||start<Date.parse(today+'T00:00:00Z')-31*86400000)fail(400,'Choose today or a Daily course from the previous 31 UTC dates.');
        // Public previews do not create player sessions, runs or dated database rows.
        const stored=await ctx.db.prepare('SELECT json FROM daily_courses WHERE date=?').get(date);
        return stored?JSON.parse(stored.json) as ReturnType<typeof generateDailyCourse>:generateDailyCourse(date);
    };
    const dailyCard=(course:Awaited<ReturnType<typeof daily>>):ShareImageCard=>({title:course.title,eyebrow:`Daily Course · ${course.date} UTC`,description:`Four fresh holes · ${course.weekday} · Difficulty ${course.difficultyLevel}/7. ${course.description}`,footer:course.date+' · Daily Course',previews:preview(course.holes)});
    const homeCard=async():Promise<ShareImageCard>=>{let holes:HoleSnapshot[]=[];try{holes=[await ctx.readHole('hello-cup')];}catch(error:any){if(![404,410].includes(error.statusCode))throw error;}return {title:'A little golf. A lot of possibility.',eyebrow:'Play free in your browser',description:'Play to earn parts. Build your own little green. Pass it on to a friend.',footer:'infini.golf',previews:preview(holes)};};
    const imageReply=async(reply:any,headers:Record<string,unknown>,card:ShareImageCard)=>{
        const image=await png.png(shareImageSvg(card));
        // Revalidate on every HTTP request so removal checks cannot be bypassed
        // by our cache. Social networks may retain their own downloaded previews.
        reply.header('Cache-Control','public, max-age=0, must-revalidate').header('ETag',image.etag).header('X-Content-Type-Options','nosniff').type('image/png');
        if(headers['if-none-match']===image.etag)return reply.status(304).send();
        return reply.send(image.body);
    };
    app.get('/share-images/home.png',async(request,reply)=>{reply.header('Cache-Control','no-store');parse(z.object({}).strict(),request.query);return imageReply(reply,request.headers,await homeCard());});
    app.get('/share-images/range.png',async(request,reply)=>{reply.header('Cache-Control','no-store');parse(z.object({}).strict(),request.query);return imageReply(reply,request.headers,rangeCard);});
    app.get('/share-images/holes/:id.png',async(request,reply)=>{reply.header('Cache-Control','no-store');const {v}=parse<{v?:number}>(versionQuery,request.query);return imageReply(reply,request.headers,holeCard(await ctx.readHole((request.params as {id:string}).id,v)));});
    app.get('/share-images/courses/:id.png',async(request,reply)=>{reply.header('Cache-Control','no-store');const {v}=parse<{v?:number}>(versionQuery,request.query);return imageReply(reply,request.headers,await courseCard(await readCourse(ctx,(request.params as {id:string}).id,v)));});
    app.get('/share-images/daily.png',async(request,reply)=>{reply.header('Cache-Control','no-store');const {date}=parse<{date?:string}>(z.object({date:z.string().max(10).optional()}).strict(),request.query);return imageReply(reply,request.headers,dailyCard(await daily(date)));});
    app.get('/api/thumbnails/:id.svg', async (request, reply) => { const id = (request.params as {
        id: string;
    }).id; const v = Number((request.query as {
        v?: string;
    }).v) || undefined; const h = (await isDailyHole(ctx, id, v)) ? (await readDailyHole(ctx, id, v || 1)) : (await ctx.readHole(id, v)); return reply.header('Cache-Control', 'public,max-age=300').type('image/svg+xml').send(thumbnail(h)); });
    app.get('/api/scorecards/:attemptId.svg', async (request, reply) => {
        const row = (await ctx.db.prepare('SELECT a.*,u.name FROM attempts a JOIN users u ON u.id=a.user_id WHERE a.id=?').get((request.params as {
            attemptId: string;
        }).attemptId)) as any;
        if (!row)
            return reply.status(404).send({ error: 'Scorecard not found.' });
        const h = row.daily_run_id ? (await readDailyHole(ctx, row.hole_id, row.version)) : (await ctx.readHole(row.hole_id, row.version, true));
        return reply.type('image/svg+xml').send(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" rx="24" fill="#F4F1E7"/><text x="50" y="70" font-family="sans-serif" font-size="30" fill="#18342F">infini.golf</text><text x="50" y="150" font-family="sans-serif" font-size="36" fill="#18342F">${esc(h.title)}</text><text x="50" y="225" font-family="sans-serif" font-size="25">${esc(row.name)} · ${row.completed ? `${row.strokes} strokes · Par ${h.par}` : 'Did not finish'}</text><text x="50" y="310" font-family="sans-serif" font-size="23">${esc(row.daily_id || row.timing_class)} · ${esc(row.created_at.slice(0, 10))}</text><text x="50" y="390" font-family="sans-serif" font-size="18">${esc(row.daily_run_id ? ctx.origin + '/daily' : (await ensureShareLink(ctx, 'hole', h.id, h.version)).url)}</text></svg>`);
    });
    const dist = resolve('dist/web');
    const rootIndex = resolve(dist, 'index.html');
    app.setNotFoundHandler(async (request, reply) => {
        if (request.url.startsWith('/api/')||request.url.startsWith('/share-images/'))
            return reply.status(404).send({ error: 'Route not found.' });
        const url = new URL(request.url, ctx.origin);
        const local = resolve(dist, '.' + decodeURIComponent(url.pathname));
        if (local.startsWith(dist + '/') || local.startsWith(dist + '\\'))
            if (existsSync(local) && extname(local)) {
                const mime: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff' };
                if (mime[extname(local)])
                    return reply.header('Cache-Control', /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\./.test(url.pathname) ? 'public,max-age=31536000,immutable' : 'no-cache').type(mime[extname(local)]).send(readFileSync(local));
            }
        let title = 'infini.golf — Play. Make. Pass it on.', description = 'A pocket-sized world of miniature golf. Play to earn parts, build your hole, and challenge a friend.', image = ctx.origin+'/share-images/home.png',imageAlt='Play, build and share miniature golf at infini.golf',canonical=ctx.origin+url.pathname,imageWidth:number=SHARE_IMAGE_WIDTH,imageHeight:number=SHARE_IMAGE_HEIGHT;
        const privatePage = url.pathname.startsWith('/admin/') || url.pathname === '/feedback'||url.searchParams.has('run');
        if (privatePage) reply.header('X-Robots-Tag', 'noindex, nofollow').header('Cache-Control', 'private, no-store');
        if (url.pathname === '/feedback') {title = 'Player Feedback — infini.golf';description = 'Share a glitch, an idea or a little tip with the infini.golf team.';}
        if (url.pathname.startsWith('/admin/')) {title = 'Staff sign-in — infini.golf';description = 'Authorized staff access.';}
        const canonicalSnapshot=async(kind:'hole'|'course',id:string,version:number)=>{
            const code=ctx.db?await ctx.db.prepare('SELECT code FROM share_links WHERE kind=? AND target_id=? AND version=?').get(kind,id,version):undefined;
            return ctx.origin+(code?'/'+code.code:`/${kind==='hole'?'h':'c'}/${encodeURIComponent(id)}?v=${version}`);
        };
        const setHole=async(h:HoleSnapshot)=>{title=h.title+' — infini.golf';description=`Par ${h.par} · by ${creatorDisplayName(h)}. ${h.description}`;image=`${ctx.origin}/share-images/holes/${encodeURIComponent(h.id)}.png?v=${h.version}`;imageAlt=`${h.title} · Par ${h.par} · miniature golf hole`;canonical=await canonicalSnapshot('hole',h.id,h.version);};
        const setCourse=async(c:Awaited<ReturnType<typeof readCourse>>)=>{title=c.title+' — infini.golf';description=`${c.holes.length} holes · Par ${c.par} · by ${creatorDisplayName(c)}. ${c.description}`;image=`${ctx.origin}/share-images/courses/${encodeURIComponent(c.id)}.png?v=${c.version}`;imageAlt=`${c.title} · ${c.holes.length} miniature golf holes`;canonical=await canonicalSnapshot('course',c.id,c.version);};
        const unavailable=(error:any,label:string)=>reply.status([400,404,410].includes(error.statusCode)?error.statusCode:500).header('Cache-Control','no-store').header('X-Robots-Tag','noindex, nofollow').type('text/html').send(`<!doctype html><html><head><meta name="robots" content="noindex,nofollow"><title>${label} unavailable — infini.golf</title></head><body><h1>${label} unavailable</h1><p>This public version is unavailable.</p><a href="/">Open infini.golf</a></body></html>`);
        const shortMatch = url.pathname.match(/^\/([A-HJ-NP-Z2-9]{7})\/?$/i);
        if (shortMatch) {
            try {
                const target = (await resolveShareLink(ctx, shortMatch[1]));
                if (target.kind === 'hole') {
                    const h = (await ctx.readHole(target.id, target.version));
                    await setHole(h);
                }
                else {
                    const c = (await readCourse(ctx, target.id, target.version));
                    await setCourse(c);
                }
            }
            catch (error: any) {
                return unavailable(error,'Course');
            }
        }
        const match = url.pathname.match(/^\/(?:embed\/)?h\/([^/]+)$/);
        if (match) {
            try {
                const {v}=parse<{v?:number}>(versionQuery,url.searchParams.has('v')?{v:url.searchParams.get('v')}:{});
                await setHole(await ctx.readHole(decodeURIComponent(match[1]),v));
            }
            catch (error: any) {
                return unavailable(error,'Hole');
            }
        }
        const courseMatch = url.pathname.match(/^\/c\/([^/]+)$/);
        if (courseMatch) {
            try {
                const {v}=parse<{v?:number}>(versionQuery,url.searchParams.has('v')?{v:url.searchParams.get('v')}:{});
                await setCourse(await readCourse(ctx,decodeURIComponent(courseMatch[1]),v));
            }
            catch (error: any) {
                return unavailable(error,'Course');
            }
        }
        if(url.pathname==='/daily'){
            try{const course=await daily(url.searchParams.get('date')||undefined);title=course.title+' — Daily Course — infini.golf';description=`${course.date} UTC · ${course.weekday} · Four holes · Difficulty ${course.difficultyLevel}/7. ${course.description}`;image=ctx.origin+'/share-images/daily.png?date='+course.date;imageAlt=`Daily Course for ${course.date}: four miniature golf holes`;canonical=ctx.origin+'/daily?date='+course.date;}catch(error:any){return unavailable(error,'Daily Course');}
        }
        if(/^\/range\/?$/.test(url.pathname)){title='Meadow Range — infini.golf';description='Ten driver shots. Five flower-ring targets. A cozy driving range with points for distance and accuracy. Play free in your browser.';image=ctx.origin+'/share-images/range.png';imageAlt='Meadow Range: a cozy driving range with five colorful targets';canonical=ctx.origin+'/range';}
        if(/^\/club\/?$/.test(url.pathname)){title='Infinigolf Club — infini.golf';description='A cozy place to meet other golfers, swap course ideas, and celebrate a lovely shot. Visit the Club; sign in to join the public conversation.';image=ctx.origin+'/art/infini-golf-landscape.png';imageAlt='infini.golf: a cozy miniature green, windmill and sleeping cat';imageWidth=1672;imageHeight=941;canonical=ctx.origin+'/club';}
        if(url.pathname==='/'){image=ctx.origin+'/art/infini-golf-landscape.png';imageAlt='infini.golf: a cozy miniature green, windmill and sleeping cat';imageWidth=1672;imageHeight=941;}
        if(privatePage)image='';
        const meta = `<title>${esc(title)}</title><link rel="canonical" href="${esc(canonical)}"><meta name="description" content="${esc(description)}"><meta property="og:site_name" content="infini.golf"><meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(canonical)}">${image ? `<meta property="og:image" content="${esc(image)}"><meta property="og:image:secure_url" content="${esc(image)}"><meta property="og:image:type" content="image/png"><meta property="og:image:width" content="${imageWidth}"><meta property="og:image:height" content="${imageHeight}"><meta property="og:image:alt" content="${esc(imageAlt)}"><meta name="twitter:image" content="${esc(image)}"><meta name="twitter:image:alt" content="${esc(imageAlt)}">` : ''}<meta name="twitter:card" content="${image?'summary_large_image':'summary'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">${privatePage?'<meta name="robots" content="noindex,nofollow">':''}`;
        if (existsSync(rootIndex)) {
            const html = readFileSync(rootIndex, 'utf8').replace(/<title>[\s\S]*?<\/title>/gi, '').replace(/<meta\b(?=[^>]*(?:name|property)\s*=\s*["'](?:description|robots|og:[^"']*|twitter:[^"']*)["'])[^>]*>/gi,'').replace(/<link\b(?=[^>]*rel\s*=\s*["']canonical["'])[^>]*>/gi,'').replace('</head>', meta + '</head>');
            return reply.header('Cache-Control', privatePage ? 'private, no-store' : 'no-cache').type('text/html').send(html);
        }
        const canonicalUrl=new URL(canonical);
        return reply.header('Cache-Control',privatePage?'private, no-store':'no-cache').type('text/html').send(`<!doctype html><html><head>${meta}</head><body><h1>${esc(title)}</h1><p>${esc(description)}</p><p>Local development: open the web app at <a href="http://127.0.0.1:5173${esc(canonicalUrl.pathname + canonicalUrl.search)}">port 5173</a>, or run npm run build to serve the finished app here.</p>${image ? `<img src="${esc(image)}" alt="${esc(imageAlt)}" width="600">` : ''}</body></html>`);
    });
}
