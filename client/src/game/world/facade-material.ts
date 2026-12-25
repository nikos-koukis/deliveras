import { MeshStandardMaterial, type Texture } from 'three';
import { cityUniforms, toCityMaterial } from '../atmosphere/city-material.ts';

/** What the shader draws on a wall. Kept in step with the GLSL below. */
export const WallStyle = {
  /** Blind: covered by the neighbour, or a parapet. */
  Party: 0,
  Neoclassical: 1,
  /** Windows and balcony doors in turn. */
  Balconies: 2,
  /** Glazing and balconies along the whole front. */
  LongBalconies: 3,
  /** Courtyard side: a few small windows. */
  Back: 4,
} as const;
/** Added to one of the three fronts: the same wall without shops, for sides that face open ground. */
export const WITHOUT_SHOPS = 4;

/** Metres. The mesh builder places balconies on the same grid. */
export const FACADE = { groundFloor: 3.8, floor: 3.2, bay: 3.2, shopBay: 4 } as const;
/** Rows and columns of the shop sign atlas. */
export const SIGN_GRID = { columns: 4, rows: 12 } as const;

const vertexHead = /* glsl */ `
/** Metres along the wall (left to right, seen from outside) and above the ground. */
attribute vec2 aSpot;
/** Wall length, wall height, building seed, WallStyle (+ WITHOUT_SHOPS). */
attribute vec4 aWall;
varying vec2 vSpot;
flat varying vec4 vWall;
`;

const vertexMain = /* glsl */ `
vSpot = aSpot;
vWall = aWall;
`;

/**
 * Draws a whole Greek facade in the fragment shader. Windows are set back into the wall
 * by following the view ray into the opening, and there is a room behind the glass, so
 * flat walls get real depth without millions of triangles.
 */
const head = /* glsl */ `
varying vec2 vSpot;
flat varying vec4 vWall;
uniform sampler2D uPlaster;
uniform sampler2D uPlasterNormal;
uniform sampler2D uShopSigns;

const float GROUND = ${FACADE.groundFloor.toFixed(1)};
const float FLOOR = ${FACADE.floor.toFixed(1)};
const float BAY = ${FACADE.bay.toFixed(1)};
const float SHOP_BAY = ${FACADE.shopBay.toFixed(1)};
const vec2 SIGN_GRID = vec2(${SIGN_GRID.columns}.0, ${SIGN_GRID.rows}.0);

struct Surface {
  vec3 color;
  float roughness;
  float metalness;
  vec3 normal;
  vec3 emissive;
  /** Share of direct sunlight that gets here. */
  float sun;
  float occlusion;
};

float inRect(vec2 p, vec2 low, vec2 high, vec2 soft) {
  vec2 mask = smoothstep(low - soft, low + soft, p) * (1.0 - smoothstep(high - soft, high + soft, p));
  return mask.x * mask.y;
}

vec3 lampColor(float pick) {
  return pick < 0.55 ? vec3(1.0, 0.72, 0.42) : pick < 0.85 ? vec3(1.0, 0.85, 0.66) : vec3(0.72, 0.86, 1.0);
}

/** What stands against the walls of a shop: shelves, a clothes rail, or a counter with pictures. */
vec3 stockOf(vec2 wall, vec2 id, float pick, vec3 paint) {
  float trade = cityHash(id + 6.3);
  if (trade < 0.4) {
    // Shelves. The same product stands several times side by side, as in any shop.
    if (wall.y > 2.15) return paint;
    float row = floor(wall.y / 0.36);
    float x = wall.x / 0.13 + 7.0 * cityHash(vec2(row, id.x));
    float kind = cityHash(vec2(floor(x / 5.0), row) + id * 7.0);
    vec2 inside = vec2(fract(x), fract(wall.y / 0.36));
    vec3 goods = mix(vec3(0.7, 0.62, 0.5), 0.5 + 0.5 * cos(6.283 * (kind * 0.35 + pick + vec3(0.0, 0.33, 0.67))), 0.38);
    goods *= (0.45 + 0.5 * cityHash(vec2(kind, 4.0))) * (0.75 + 0.25 * sin(inside.x * 3.14));
    float item = step(0.1, inside.y) * step(inside.y, 0.45 + 0.4 * cityHash(vec2(kind, 9.0)));
    vec3 back = vec3(0.4, 0.36, 0.31) * (0.55 + 0.45 * (1.0 - inside.y));
    return inside.y < 0.08 ? vec3(0.72, 0.68, 0.6) : mix(back, goods, item);
  }
  if (trade < 0.75) {
    // Clothes on a rail, under a row of folded ones.
    float x = wall.x / 0.075;
    float piece = cityHash(vec2(floor(x), id.x));
    float hem = 0.55 + 0.35 * cityHash(vec2(floor(x / 6.0), id.y));
    if (wall.y > hem && wall.y < 1.6) {
      vec3 dye = piece < 0.35 ? vec3(0.12, 0.13, 0.17) : piece < 0.6 ? vec3(0.72, 0.68, 0.61) : piece < 0.8 ? vec3(0.3, 0.36, 0.44) : vec3(0.5, 0.24, 0.2);
      return dye * (0.55 + 0.45 * sin(fract(x) * 3.14));
    }
    if (abs(wall.y - 1.64) < 0.02) return vec3(0.2);
    if (wall.y > 1.95 && wall.y < 2.0) return vec3(0.35, 0.25, 0.17);
    return paint;
  }
  // A counter with pictures or price lists above it.
  if (wall.y < 1.05) return mix(vec3(0.36, 0.25, 0.17), vec3(0.6, 0.58, 0.55), step(0.5, pick)) * (wall.y > 1.0 ? 1.5 : 1.0);
  vec2 frame = vec2(abs(fract(wall.x / 1.1) - 0.5) * 1.1, abs(wall.y - 1.75));
  if (frame.x < 0.36 && frame.y < 0.26) {
    return frame.x > 0.33 || frame.y > 0.23 ? vec3(0.15) : mix(vec3(0.75, 0.7, 0.6), vec3(0.3, 0.36, 0.38), cityNoise(wall * 6.0 + id));
  }
  return paint;
}

/** Looks through the glass at \`from\` into a box-shaped room and returns the light coming back. */
vec3 lookIntoRoom(vec2 from, vec3 ray, vec3 size, vec2 id, float lit, bool isShop) {
  vec3 step3 = ray;
  step3.x = abs(step3.x) < 1e-4 ? 1e-4 : step3.x;
  step3.y = abs(step3.y) < 1e-4 ? 1e-4 : step3.y;
  float tx = ((step3.x > 0.0 ? size.x * 0.5 : -size.x * 0.5) - from.x) / step3.x;
  float ty = ((step3.y > 0.0 ? size.y : 0.0) - from.y) / step3.y;
  float tz = size.z / step3.z;
  float t = min(tz, min(tx, ty));
  vec3 hit = vec3(from, 0.0) + step3 * t;
  float pick = cityHash(id + 3.7);
  vec3 paint = mix(vec3(0.82, 0.76, 0.66), vec3(0.6, 0.68, 0.7), pick);
  vec3 color;
  if (t == ty) {
    color = step3.y > 0.0 ? vec3(0.85) : vec3(0.42, 0.3, 0.2);
  } else {
    vec2 wall = t == tz ? hit.xy : hit.zy;
    color = paint;
    if (isShop) {
      color = stockOf(wall, id, pick, paint);
    } else if (t == tz) {
      // A wardrobe or a picture is enough to read as a home.
      float side = cityHash(id + 1.3) - 0.5;
      if (abs(wall.x - side * 1.6) < 0.55 && wall.y < 1.9) color = vec3(0.3, 0.2, 0.13);
      if (abs(wall.x + side * 1.8) < 0.4 && abs(wall.y - 1.6) < 0.28) color = vec3(0.35, 0.42, 0.45) * (0.6 + pick);
    }
  }
  vec3 lamp = vec3(0.0, size.y - 0.35, size.z * 0.5);
  float away = distance(hit, lamp);
  vec3 bulb = isShop ? mix(vec3(1.0, 0.9, 0.78), vec3(0.95, 0.98, 1.0), pick) : lampColor(cityHash(id + 5.1));
  vec3 inside = color * bulb * lit * 2.6 / (1.0 + away * away * 0.42);
  vec3 outside = color * uSkyGlow * 0.3 * exp(-hit.z * 0.75);
  return inside + outside;
}

struct Opening {
  /** Half width, bottom, top and depth of the hole. */
  float halfWidth;
  float low;
  float high;
  float depth;
  /** 0 home, 1 shop, 2 street door, 3 closed shutter. */
  float kind;
};

/** Follows the view ray into an opening. \`q\` is relative to its middle at floor height. */
void drawOpening(inout Surface s, Opening o, vec2 q, vec2 id, vec3 ray, vec3 light, vec3 T, vec3 N, float room, vec2 px) {
  vec2 r = vec2(abs(ray.x) < 1e-4 ? 1e-4 : ray.x, abs(ray.y) < 1e-4 ? 1e-4 : ray.y);
  float toGlass = o.depth / ray.z;
  vec2 g = q + r * toGlass;
  bool isGlass = abs(g.x) < o.halfWidth && g.y > o.low && g.y < o.high;
  float deep = o.depth;
  vec2 hit = g;
  if (!isGlass) {
    float tx = ((r.x > 0.0 ? o.halfWidth : -o.halfWidth) - q.x) / r.x;
    float ty = ((r.y > 0.0 ? o.high : o.low) - q.y) / r.y;
    float t = min(tx, ty);
    deep = t * ray.z;
    hit = q + r * t;
    s.normal = tx < ty ? -sign(r.x) * T : vec3(0.0, -sign(r.y), 0.0);
    // Marble sill, plastered sides.
    if (ty <= tx && r.y < 0.0) s.color = vec3(0.72, 0.7, 0.66);
  }
  // Is this point of the opening in the shade of its own edge?
  if (light.z > 0.01) {
    vec2 leaves = hit + light.xy * (deep / light.z);
    s.sun *= inRect(leaves, vec2(-o.halfWidth, o.low), vec2(o.halfWidth, o.high), vec2(0.015));
  }
  s.occlusion *= mix(1.0, 0.55, clamp(deep / 0.3, 0.0, 1.0));
  if (!isGlass) return;

  float seed = vWall.z;
  float height = o.high - o.low;
  float up = (g.y - o.low) / height;
  vec2 soft = px * 0.7;
  s.normal = N;

  // Roller shutter: every Greek window has one, and no two are at the same height.
  float roll = cityHash(id + 11.0);
  float drop = roll < 0.4 ? 0.0 : roll < 0.75 ? 0.45 * cityHash(id + 12.0) : 0.55 + 0.45 * cityHash(id + 13.0);
  drop = max(drop, step(0.6, cityHash(id + 14.0)) * uNight);
  if (o.kind > 2.5) drop = 1.0;
  else if (o.kind > 0.5) drop = 0.0;
  if (up > 1.0 - drop) {
    float pitch = o.kind > 2.5 ? 0.1 : 0.055;
    float fade = 1.0 - smoothstep(0.25, 0.6, px.y / pitch);
    float wave = cos(6.2832 * g.y / pitch);
    s.normal = normalize(N + vec3(0.0, wave * 0.5 * fade, 0.0));
    vec3 blind = seed < 0.45 ? vec3(0.78, 0.76, 0.7) : seed < 0.75 ? vec3(0.36, 0.24, 0.16) : vec3(0.62, 0.64, 0.64);
    if (o.kind > 2.5) blind = mix(vec3(0.42, 0.45, 0.46), vec3(0.5, 0.42, 0.33), cityHash(id + 2.0));
    s.color = blind * (0.86 + 0.14 * fade * wave) * (0.8 + 0.3 * cityNoise(g * vec2(1.4, 0.5) + id * 5.0));
    s.roughness = 0.62;
    return;
  }

  // Aluminium frame.
  float panes = o.kind > 0.5 && o.kind < 1.5 ? max(2.0, floor(o.halfWidth * 2.0 / 1.25 + 0.5)) : 2.0;
  float paneWidth = o.halfWidth * 2.0 / panes;
  float x = mod(g.x + o.halfWidth, paneWidth);
  float edge = min(min(x, paneWidth - x), min(g.y - o.low, o.high - g.y));
  float frame = 1.0 - smoothstep(0.045 - soft.x, 0.045 + soft.x, edge);
  if (o.kind > 0.5 && o.kind < 1.5) frame = max(frame, 1.0 - smoothstep(0.02, 0.02 + soft.y * 2.0, abs(g.y - 2.15) - 0.015));
  vec3 metal = seed < 0.55 ? vec3(0.82, 0.82, 0.8) : seed < 0.8 ? vec3(0.2, 0.13, 0.09) : vec3(0.12, 0.13, 0.14);
  if (o.kind > 0.5) metal = seed < 0.5 ? vec3(0.1, 0.1, 0.11) : vec3(0.45, 0.46, 0.47);

  bool isShop = o.kind > 0.5 && o.kind < 1.5;
  float lit = isShop
    ? uLitShops * (cityHash(id + 21.0) < 0.85 ? 1.0 : 0.15)
    : o.kind > 1.5 ? 0.5 * uNight : step(cityHash(id + 20.0), uLitHomes) * (0.6 + 0.6 * cityHash(id + 22.0));
  vec3 seen = lookIntoRoom(g, ray, vec3(room, 2.9, isShop ? 5.5 : 3.8), id, lit, isShop);
  if (!isShop) {
    // Curtains, drawn to the sides or closed.
    float open = cityHash(id + 30.0) * 1.25;
    float folds = 0.75 + 0.25 * sin(g.x * 38.0 + 3.0 * sin(g.x * 9.0));
    float curtain = step(open, abs(g.x) / o.halfWidth) * 0.8 * step(0.25, cityHash(id + 31.0));
    vec3 cloth = mix(vec3(0.95, 0.92, 0.85), vec3(0.8, 0.62, 0.5), step(0.75, cityHash(id + 32.0)));
    seen = mix(seen, cloth * folds * (uSkyGlow * 0.3 + lampColor(cityHash(id + 5.1)) * lit * 0.55), curtain);
  }
  // Panes are never quite flat, which is what makes real reflections wobble.
  vec2 pane = id + floor((g.x + o.halfWidth) / paneWidth);
  vec2 bend = (vec2(cityHash(pane + 40.0), cityHash(pane + 41.0)) - 0.5) * 0.035;
  s.normal = normalize(N + T * bend.x + vec3(0.0, bend.y, 0.0));
  s.color = mix(vec3(0.1, 0.12, 0.13), metal, frame);
  s.metalness = mix(1.0, 0.0, frame);
  s.roughness = mix(0.05, 0.45, frame);
  s.emissive = seen * (1.0 - frame) * 0.85;
  if (isShop && g.y < 0.75 && cityHash(id + 33.0) < 0.4) {
    // Frosted film along the bottom of the window.
    vec3 film = mix(vec3(0.62, 0.63, 0.62), vec3(0.24, 0.3, 0.36), step(0.6, cityHash(id + 34.0)));
    s.color = mix(film, metal, frame);
    s.metalness = 0.0;
    s.roughness = 0.4;
    s.emissive = film * lit * 0.12 * (1.0 - frame);
  }
}

Surface drawFacade(vec3 paint) {
  vec2 p = vSpot;
  vec2 px = max(fwidth(p), vec2(1e-4));
  float seed = vWall.z;
  float style = floor(vWall.w + 0.5);
  bool hasShops = style < 4.5;
  if (!hasShops) style -= ${WITHOUT_SHOPS}.0;
  vec3 N = normalize(vCityNormal);
  vec3 T = vec3(N.z, 0.0, -N.x);
  vec3 view = normalize(vCityPosition - cameraPosition);
  vec3 ray = vec3(dot(view, T), view.y, max(-dot(view, N), 0.03));
  vec3 light = vec3(dot(uLight, T), uLight.y, dot(uLight, N));

  // Painted plaster, dirtier low down and where rain runs.
  vec2 at = vec2(p.x + seed * 17.0, p.y);
  vec3 grain = texture2D(uPlaster, at / 2.4).rgb;
  float tone = dot(grain, vec3(0.333)) / 0.5;
  float streaks = cityNoise(vec2(at.x * 2.3, at.y * 0.22)) * cityNoise(vec2(at.x * 0.31, at.y * 0.11 + 7.0));
  float splash = 1.0 - smoothstep(0.0, 1.1, p.y + cityNoise(at * 1.5) * 0.5);
  Surface s;
  s.color = paint * mix(1.0, tone, 0.55) * (1.0 - 0.42 * streaks) * (1.0 - 0.3 * splash);
  s.roughness = 0.88;
  s.metalness = 0.0;
  s.emissive = vec3(0.0);
  s.sun = 1.0;
  // Narrow streets see little sky near the ground.
  s.occlusion = mix(0.5, 1.0, smoothstep(0.0, 15.0, p.y));
  vec2 bump = (texture2D(uPlasterNormal, at / 2.4).xy * 2.0 - 1.0) * 0.55;
  s.normal = normalize(N + T * bump.x + vec3(0.0, bump.y, 0.0));
  if (style < 0.5) return s;

  float detail = 1.0 - smoothstep(0.35, 0.9, max(px.x, px.y));

  if (p.y < GROUND && style < 3.5 && hasShops) {
    float shops = max(1.0, floor(vWall.x / SHOP_BAY + 0.5));
    float width = vWall.x / shops;
    float bay = clamp(floor(p.x / width), 0.0, shops - 1.0);
    vec2 q = vec2(p.x - (bay + 0.5) * width, p.y);
    vec2 id = vec2(bay + seed * 57.0, seed * 131.0);
    float pick = cityHash(id + 0.5);
    // Stone cladding on the piers.
    vec3 stone = seed < 0.4 ? vec3(0.62, 0.58, 0.52) : seed < 0.7 ? vec3(0.33, 0.32, 0.32) : paint * 0.9;
    float joint = min(abs(fract(p.y / 0.9) - 0.5), 1.0);
    if (p.y < 2.9) {
      s.color = stone * (0.84 + 0.16 * cityNoise(at * 9.0) + 0.12 * cityNoise(at * 31.0)) * (joint > 0.488 ? 0.7 : 1.0) * (1.0 - 0.25 * splash);
      s.roughness = 0.45;
      s.normal = normalize(mix(N, s.normal, 0.25));
    }
    if (width < 1.8) return s;
    Opening o;
    o.halfWidth = width * 0.5 - 0.24;
    o.low = 0.0;
    o.high = 2.8;
    o.depth = 0.24;
    o.kind = pick < 0.66 ? 1.0 : pick < 0.82 ? 3.0 : 2.0;
    if (o.kind == 1.0) o.low = 0.22;
    if (o.kind == 2.0) {
      o.halfWidth = min(0.95, o.halfWidth);
      o.high = 2.65;
      o.depth = 0.5;
    }
    if (abs(q.x) < o.halfWidth && q.y > o.low && q.y < o.high) {
      drawOpening(s, o, q, id, ray, light, T, N, width, px);
      return s;
    }
    // The shop's name over the window.
    vec2 board = vec2((q.x / (width - 0.3)) + 0.5, (p.y - 2.9) / 0.72);
    if (o.kind != 2.0 && board.x > 0.0 && board.x < 1.0 && board.y > 0.0 && board.y < 1.0) {
      float which = floor(cityHash(id + 8.0) * SIGN_GRID.x * SIGN_GRID.y);
      vec2 cell = vec2(mod(which, SIGN_GRID.x), floor(which / SIGN_GRID.x));
      vec2 uv = (cell + clamp(board, 0.01, 0.99)) / SIGN_GRID;
      vec3 sign3 = textureGrad(uShopSigns, uv, dFdx(vSpot) / (width * SIGN_GRID), dFdy(vSpot) / (0.72 * SIGN_GRID)).rgb;
      s.color = sign3;
      s.roughness = 0.35;
      s.normal = N;
      float on = o.kind == 1.0 ? step(cityHash(id + 23.0), 0.75) : 0.0;
      s.emissive = litSign(sign3) * on * uNight * uLitShops * 1.15;
    }
    return s;
  }

  // Ground floor flats and courtyard sides start a step above the street.
  float base = style > 3.5 || p.y < GROUND ? 0.6 : GROUND;
  float above = p.y - base;
  float floorIndex = floor(above / FLOOR);
  float bays = max(1.0, floor(vWall.x / BAY + 0.5));
  float width = vWall.x / bays;
  float bay = clamp(floor(p.x / width), 0.0, bays - 1.0);
  vec2 q = vec2(p.x - (bay + 0.5) * width, above - floorIndex * FLOOR);
  vec2 id = vec2(bay + seed * 57.0, floorIndex + seed * 131.0);
  float top = base + (floorIndex + 1.0) * FLOOR;
  if (above < 0.0 || top > vWall.y + 0.3 || width < 1.6) return s;

  if (base < GROUND) id.y -= 0.5;
  Opening o;
  o.kind = 0.0;
  o.depth = 0.2;
  if (style < 1.5) {
    o.halfWidth = 0.55;
    o.low = 0.55;
    o.high = 2.7;
  } else if (style < 3.5 && base < GROUND) {
    // Nobody wants a balcony door at street level.
    o.halfWidth = 0.72;
    o.low = 0.95;
    o.high = 2.32;
  } else if (style < 2.5) {
    bool isDoor = mod(bay, 2.0) > 0.5;
    o.halfWidth = isDoor ? 1.0 : 0.72;
    o.low = isDoor ? 0.08 : 0.95;
    o.high = 2.32;
  } else if (style < 3.5) {
    o.halfWidth = width * 0.37;
    o.low = 0.08;
    o.high = 2.4;
  } else {
    if (cityHash(id + 0.9) < 0.45) return s;
    o.halfWidth = 0.5;
    o.low = 1.0;
    o.high = 2.15;
    o.depth = 0.14;
  }
  o.halfWidth = min(o.halfWidth, width * 0.5 - 0.2);

  if (abs(q.x) < o.halfWidth && q.y > o.low && q.y < o.high) {
    drawOpening(s, o, q, id, ray, light, T, N, width, px);
    return s;
  }

  if (style < 1.5) {
    // Plaster surround, a cornice at each floor and wooden shutters folded back.
    vec2 soft = px;
    float surround = inRect(q, vec2(-o.halfWidth - 0.16, o.low - 0.1), vec2(o.halfWidth + 0.16, o.high + 0.2), soft);
    float cornice = inRect(q, vec2(-9.0, -0.02), vec2(9.0, 0.2), soft);
    vec3 trim = mix(vec3(0.86, 0.83, 0.76), paint, 0.15) * mix(1.0, tone, 0.4);
    s.color = mix(s.color, trim, max(surround, cornice));
    float slope = (smoothstep(0.2, 0.12, q.y) - smoothstep(0.04, -0.02, q.y)) * cornice * detail;
    s.normal = normalize(s.normal + vec3(0.0, slope * 0.8, 0.0));
    float side = abs(q.x) - o.halfWidth;
    if (side > 0.03 && side < 0.5 && q.y > o.low && q.y < o.high && width > 2.3) {
      vec3 wood = seed < 0.4 ? vec3(0.12, 0.24, 0.17) : seed < 0.7 ? vec3(0.27, 0.16, 0.09) : vec3(0.2, 0.3, 0.38);
      float fade = 1.0 - smoothstep(0.25, 0.6, px.y / 0.07);
      float wave = cos(6.2832 * q.y / 0.07);
      float rim = inRect(vec2(side, q.y), vec2(0.09, o.low + 0.08), vec2(0.44, o.high - 0.08), soft);
      s.color = wood * (0.85 + 0.3 * cityNoise(q * vec2(20.0, 2.0) + id));
      s.normal = normalize(N + vec3(0.0, wave * 0.55 * fade * rim, 0.0));
      s.roughness = 0.6;
    }
  } else if (style < 3.5) {
    // The edge of the concrete slab shows between floors.
    float slab = inRect(q, vec2(-9.0, -0.02), vec2(9.0, 0.16), px);
    s.color = mix(s.color, mix(paint, vec3(0.8, 0.78, 0.74), 0.5) * mix(1.0, tone, 0.5), slab * 0.8);
  }
  return s;
}
`;

/** One material for all walls of the city. */
export function createFacadeMaterial(
  plaster: Texture,
  plasterNormal: Texture,
  shopSigns: Texture,
): MeshStandardMaterial {
  return toCityMaterial(new MeshStandardMaterial({ vertexColors: true }), {
    key: 'facade',
    uniforms: {
      ...cityUniforms,
      uPlaster: { value: plaster },
      uPlasterNormal: { value: plasterNormal },
      uShopSigns: { value: shopSigns },
    },
    vertexHead,
    vertexMain,
    head,
    color: /* glsl */ `
      Surface facade = drawFacade(diffuseColor.rgb);
      diffuseColor.rgb = facade.color;
    `,
    surface: /* glsl */ `
      roughnessFactor = facade.roughness;
      metalnessFactor = facade.metalness;
    `,
    normal: /* glsl */ `normal = normalize((viewMatrix * vec4(facade.normal, 0.0)).xyz);`,
    emissive: /* glsl */ `totalEmissiveRadiance += facade.emissive;`,
    light: /* glsl */ `
      reflectedLight.directDiffuse *= facade.sun;
      reflectedLight.directSpecular *= facade.sun;
      reflectedLight.indirectDiffuse *= facade.occlusion;
    `,
  });
}
