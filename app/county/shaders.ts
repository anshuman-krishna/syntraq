import { STUFF } from './model'

// lamps on posts, see things.ts
export const LAMPS = 5
const names = Object.entries(STUFF).map(([name, number]) => `const int ${name.toUpperCase()} = ${number};`).join('\n')

// everything is placed the same way: a point, turned, tilted, made bigger and moved. what stands
// still gets that from a constant, a wood gets it from a list
const PLACED = `
layout(location = 0) in vec3 aPoint;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aMade;
layout(location = 3) in vec4 aPlace;
layout(location = 4) in vec3 aTurn;
vec3 turned(vec3 p) {
  float t = aTurn.y, h = aTurn.x;
  p = vec3(p.x, p.y * cos(t) + p.z * sin(t), p.z * cos(t) - p.y * sin(t));
  return vec3(p.x * cos(h) + p.z * sin(h), p.y, p.z * cos(h) - p.x * sin(h));
}
vec3 placed() { return aPlace.xyz + turned(aPoint) * aPlace.w; }
`

export const SHADOW_VERTEX = `#version 300 es
precision highp float;
${PLACED}
uniform mat4 uLight;
void main() { gl_Position = uLight * vec4(placed(), 1.0); }`

export const SHADOW_FRAGMENT = `#version 300 es
precision mediump float;
void main() {}`

export const VERTEX = `#version 300 es
precision highp float;
${PLACED}
uniform mat4 uView;
uniform mat4 uLight;
uniform vec3 uSunAt;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vShadow;
out float vTone;
out float vOwn;
flat out int vStuff;
void main() {
  vWorld = placed();
  vNormal = turned(aNormal);
  // a little off the surface, or it would throw a shadow on itself
  float slant = 1.0 - max(0.0, dot(vNormal, uSunAt));
  vShadow = (uLight * vec4(vWorld + vNormal * (0.012 + 0.05 * slant), 1.0)).xyz * 0.5 + 0.5;
  vStuff = int(aMade.x + 0.5);
  vTone = aMade.y / 255.0;
  vOwn = aTurn.z;
  gl_Position = uView * vec4(vWorld, 1.0);
}`

export const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
${names}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vShadow;
in float vTone;
in float vOwn;
flat in int vStuff;
out vec4 colour;

uniform sampler2DShadow uShadow;
uniform float uDots;
uniform vec3 uEye;
uniform vec3 uSunAt;
uniform vec3 uSun;
uniform vec3 uSky;
uniform vec3 uGround;
uniform float uNight;
// colours of the page, in linear light
uniform vec3 uPaper;
uniform vec3 uCard;
uniform vec3 uInk;
uniform vec3 uAccent;
uniform vec3 uWarn;
uniform vec3 uBad;
uniform vec3 uLamps[${LAMPS}];
uniform vec4 uTrucks[3];
uniform vec4 uBlink[3];
uniform vec4 uFade;
uniform vec4 uVeil;
uniform vec2 uScreen;

float scatter(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(scatter(i), scatter(i + vec2(1, 0)), f.x), mix(scatter(i + vec2(0, 1)), scatter(i + vec2(1, 1)), f.x), f.y);
}
float lit() {
  if (any(lessThan(vShadow, vec3(0.0))) || any(greaterThan(vShadow, vec3(1.0)))) return 1.0;
  // sixteen looks at the map, weighed so that a shadow's edge is soft and not stepped
  vec2 at = vShadow.xy * uDots - 0.5;
  vec2 base = floor(at), f = at - base;
  float sum = 0.0;
  for (int y = -1; y <= 2; y++) {
    for (int x = -1; x <= 2; x++) {
      vec2 w = 1.0 - clamp(abs(vec2(x, y) - f) / 2.0, 0.0, 1.0);
      sum += w.x * w.y * texture(uShadow, vec3((base + vec2(x, y) + 0.5) / uDots, vShadow.z));
    }
  }
  return sum / 4.0;
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 away = uEye - vWorld;
  float far = length(away);
  away /= far;
  vec3 paint = uCard;
  vec3 shine = vec3(0.0);
  float close = 1.0;
  float gloss = 0.0;

  if (vStuff == CARD) {
    // sheets differ a little, as sheets do
    float sheet = floor(vWorld.y / 0.26 + 0.5);
    paint *= 0.955 + 0.045 * scatter(vec2(sheet, 3.7)) + 0.05 * (grain(vWorld.xz * 26.0) - 0.5) + 0.006 * min(sheet, 14.0);
    close = 1.0 - 0.42 * exp(-vTone * 5.5) - 0.16 * exp(-vTone * 1.6);
  } else if (vStuff == EDGE) {
    paint *= 0.8 + 0.06 * (grain(vec2((vWorld.x + vWorld.z) * 18.0, vWorld.y * 60.0)) - 0.5);
    close = 0.72 + 0.28 * vTone;
  } else if (vStuff == ROAD) {
    paint = mix(uCard, uInk, mix(0.4, 0.62, uNight)) * (0.97 + 0.08 * (grain(vWorld.xz * 30.0) - 0.5));
  } else if (vStuff == LINE) {
    paint = uCard * mix(1.1, 1.6, uNight);
  } else if (vStuff == WHITE) {
    paint = uCard * (0.97 + 0.07 * vTone);
  } else if (vStuff == ROOF) {
    paint = mix(uCard, uInk, 0.2 + 0.16 * vTone);
  } else if (vStuff == DARK) {
    paint = mix(uCard, uInk, mix(0.86, 0.5, uNight)) * 0.6;
    gloss = 0.5;
  } else if (vStuff == PAINT) {
    paint = uAccent * mix(1.0, 0.62, uNight);
    gloss = 0.7;
  } else if (vStuff == STEEL) {
    paint = mix(uCard, uInk, 0.18 + 0.4 * vTone);
    gloss = 0.3;
  } else if (vStuff == TREE) {
    paint = mix(uCard, uInk, 0.16 + 0.14 * vOwn) * (0.72 + 0.28 * vTone);
    close = 0.7 + 0.3 * vTone;
  } else if (vStuff == EARTH) {
    paint = mix(uCard, uInk, 0.22 + 0.25 * vTone) * (0.9 + 0.2 * grain(vWorld.xz * 22.0 + vWorld.y * 17.0));
  } else if (vStuff == WATER) {
    float ripple = grain(vWorld.xz * vec2(3.0, 1.4) + 4.0) * 0.6 + grain(vWorld.xz * 7.0) * 0.4;
    paint = mix(uCard, uInk, mix(0.26, 0.62, uNight)) * (0.96 + 0.08 * ripple);
    n = normalize(vec3((ripple - 0.5) * 0.06, 1.0, 0.0));
    gloss = 0.8;
  } else if (vStuff == WINDOW) {
    paint = mix(uCard, uInk, mix(0.62, 0.3, uNight));
    shine = vec3(0.95, 0.6, 0.27) * vTone * uNight;
    gloss = 0.6;
  } else if (vStuff == LAMP) {
    paint = uCard;
    shine = vec3(1.0, 0.86, 0.6) * uNight * 1.6;
  } else if (vStuff == BRAKE) {
    paint = uBad;
    shine = uBad * uNight * 1.4;
  } else if (vStuff == BEACON) {
    paint = uWarn * 1.3;
  }

  float sun = max(0.0, dot(n, uSunAt)) * lit();
  vec3 light = mix(uGround, uSky, 0.5 + 0.5 * n.y) * close + uSun * sun * mix(1.0, close, 0.35);

  // lamps, once it is dark
  if (uNight > 0.01) {
    for (int i = 0; i < ${LAMPS}; i++) {
      vec3 to = uLamps[i] - vWorld;
      float d2 = dot(to, to);
      light += vec3(1.0, 0.7, 0.36) * uNight * 17.0 * max(0.0, dot(n, to) / sqrt(d2) * 0.9 + 0.1) / (0.8 + d2 * 1.5) * smoothstep(64.0, 9.0, d2);
    }
    for (int i = 0; i < 3; i++) {
      // headlights, from a bit in front of the truck
      vec2 ahead = vec2(sin(uTrucks[i].w), cos(uTrucks[i].w));
      vec3 to = uTrucks[i].xyz + vec3(ahead.x * 0.72, 0.3, ahead.y * 0.72) - vWorld;
      float d = length(to);
      float along = dot(-to.xz, ahead);
      float across = abs(dot(-to.xz, vec2(ahead.y, -ahead.x)));
      float beam = smoothstep(0.0, 0.5, along) * (1.0 - smoothstep(0.35, 1.0, across / (0.32 + along * 0.42)));
      light += vec3(1.0, 0.92, 0.74) * uNight * uBlink[i].w * beam * 15.0 / (1.0 + d * d * 0.5);
    }
  }
  // what the amber light on a roof throws around as it turns
  for (int i = 0; i < 3; i++) {
    if (uBlink[i].x <= 0.0) continue;
    vec3 to = uTrucks[i].xyz + vec3(0.0, 0.75, 0.0) - vWorld;
    float d2 = dot(to, to);
    float turn = 0.5 + 0.5 * cos(atan(to.x, to.z) - uBlink[i].y);
    light += mix(uWarn, uBad, uBlink[i].z) * uBlink[i].x * mix(0.35, 1.5, uNight) * turn * turn * turn * turn / (0.5 + d2 * 0.9);
  }
  if (vStuff == BEACON && vOwn >= 0.0 && vTone > 0.9) {
    vec4 blink = uBlink[int(vOwn + 0.5)];
    shine = mix(uWarn, uBad, blink.z) * blink.x * (0.6 + 1.8 * pow(0.5 + 0.5 * cos(blink.y), 4.0));
  }

  vec3 half_ = normalize(uSunAt + away);
  float glance = pow(1.0 - max(0.0, dot(n, away)), 4.0);
  vec3 seen = paint * light + shine + gloss * (uSun * sun * pow(max(0.0, dot(n, half_)), 60.0) * 0.5 + uSky * glance * 0.35);

  // bright things get paler, not just brighter
  seen = seen / (1.0 + 0.22 * max(seen - 0.55, 0.0));
  // the land ends in the page
  float end = smoothstep(uFade.x, uFade.y, far);
  end = max(end, smoothstep(uFade.z, uFade.w, length((vWorld.xz - vec2(6.0, 14.0)) * vec2(0.86, 1.0))));
  // and so does the picture, behind the words
  vec2 at = gl_FragCoord.xy / uScreen;
  float veil = uVeil.w * (1.0 - smoothstep(uVeil.x - uVeil.z, uVeil.x + uVeil.z, at.x)) * smoothstep(uVeil.y - 0.2, uVeil.y + 0.04, at.y);
  seen = mix(seen, uPaper, max(end, veil));
  colour = vec4(pow(clamp(seen, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`
