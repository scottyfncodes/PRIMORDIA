export const VERT = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** All positions are in bands (see BAND in world.ts), y pointing down like the simulation. */
export const FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uCam, uHalf, uRes;
uniform vec3 uTurf;                    // turf, embers, grain (how closely the ground is looked at)
uniform float uT, uLight, uMicro, uWinter, uLand;
uniform vec4 uZ;                       // shallows, thicket, vents, abyss
uniform vec3 uDeep, uNear, uField;
uniform vec3 uG, uA, uB, uC, uS;       // ground, meadow, shade, bare earth, sand
uniform sampler2D tN, tD, tF;
out vec4 frag;

const vec3 SUN = vec3(-0.52, -0.60, 0.61);
const mat2 R1 = mat2(0.80, 0.60, -0.60, 0.80), R2 = mat2(0.28, -0.96, 0.96, 0.28);
vec4 N(vec2 p) { return texture(tN, p); }
vec2 slope(vec4 n) { return n.gb - 0.5; }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

/** Light focused by the surface: a wandering web of bright threads (periodic, so it is bent by noise to hide the repeat). */
float caustic(vec2 p) {
  vec2 q = mod((p + slope(N(p * 0.045 + uT * 0.002)) * 1.3) * 2.05, 6.28318) - 250.0;
  vec2 i = q;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t = uT * 0.42 * (1.0 - 3.5 / float(n + 1));
    i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + t) / 0.005), q.y / (cos(i.y + t) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return min(1.4, pow(abs(c), 8.0));
}

vec3 land(vec2 p, float sd, float forest) {   // sd: how far inland, for the beach
  p *= uTurf.z;
  vec4 a = N(p * 0.019), b = N(R1 * p * 0.071 + 0.37), c = N(R2 * p * 0.27);
  float rough = c.r - 0.5;
  float meadow = smoothstep(0.42, 0.60, b.r + rough * 0.45);
  float shade = smoothstep(0.50, 0.66, a.r + rough * 0.30 + (forest - 0.5) * 0.45);
  float bare = smoothstep(0.55, 0.64, N(R2 * p * 0.037 + 0.71).r + rough * 0.42) * (1.0 - shade * 0.7);
  vec3 col = mix(uG, uA, meadow * 0.85);
  col = mix(col, uB, shade * 0.72);
  col = mix(col, uC, bare * 0.85);
  // surface: blades where it is green, grit and stones where it is not (two unrelated scales hide the repeat)
  vec3 d1 = texture(tD, p * 0.27).rgb, d2 = texture(tD, R1 * p * 0.19 + 0.4).rgb;
  float turf = uTurf.x * (1.0 - bare * 0.9);
  float surf = mix(mix(d1.g, d2.g, 0.35), mix(d1.r, d2.r, 0.4 + rough), turf);
  col *= 1.0 + (surf - 0.5) * mix(1.25, 1.05, turf);
  // where nothing grows the earth dries and splits into plates
  float open = (1.0 - uTurf.x) * (0.35 + 0.65 * bare);
  if (open > 0.02) {
    vec2 cp = p * 0.115 + slope(c) * 0.05;
    float split = smoothstep(0.60, 0.74, N(cp).a) * smoothstep(0.42, 0.62, a.r * 0.5 + b.r * 0.5 + uTurf.y * 0.10);
    col *= 1.0 - split * open * 0.55;
    col *= 1.0 + (N(cp - 0.004).a - N(cp).a) * open * 1.6;
  }
  // relief: long swells of ground, hummocks and lumps, lit from the upper left
  vec2 g = slope(a) * 1.0 + slope(b) * R1 * 0.75 + slope(c) * R2 * 0.42;
  float sun = dot(normalize(vec3(-g * 2.1, 1.0)), SUN);
  float lit = clamp((sun - 0.61) * 1.55 + 0.52, 0.0, 1.25);
  col *= mix(vec3(0.56, 0.64, 0.78), vec3(1.30, 1.20, 1.02), lit);
  // the beach: grass gives way raggedly to dry sand, then damp sand
  float edge = sd + rough * 1.5 + (b.r - 0.5) * 1.3;
  float sandK = smoothstep(2.25, 1.55, edge);
  if (sandK > 0.0) {
    vec3 sand = uS * (0.90 + (texture(tD, R1 * p * 0.17).b - 0.5) * 0.34 + (d1.g - 0.5) * 0.42);
    sand *= mix(vec3(0.74, 0.77, 0.86), vec3(1.10, 1.06, 1.0), lit);
    // the strand line: weed and shell left by the highest wave
    float strand = smoothstep(0.16, 0.0, abs(sd - 0.92 - (b.r - 0.5) * 0.7)) * smoothstep(0.52, 0.70, N(p * 0.55).r + (d1.g - 0.5) * 0.4);
    sand = mix(sand, sand * vec3(0.46, 0.42, 0.34), strand * 0.75);
    float damp = smoothstep(0.62, 0.18, sd + rough * 0.22);
    sand *= mix(vec3(1.0), vec3(0.60, 0.55, 0.50), damp);
    col = mix(col, col * 0.55, smoothstep(0.0, 0.5, sandK) * smoothstep(1.0, 0.5, sandK) * 0.55);
    col = mix(col, sand, smoothstep(0.30, 0.72, sandK + (surf - 0.5) * 0.5 * turf));
  }
  // embers still breathing in the cracks of the burned ground
  if (uTurf.y > 0.0) {
    float seam = smoothstep(0.62, 0.80, N(p * 0.115 + slope(c) * 0.05).a) * smoothstep(0.52, 0.66, N(p * 0.043 + 0.5).r + rough * 0.1);
    col = mix(col, col * 0.35, seam * 0.7);
    col += vec3(1.0, 0.30, 0.06) * seam * seam * uTurf.y * (0.55 + 0.40 * sin(uT * 1.3 + p.x * 3.0 + p.y * 2.0));
  }
  return col;
}

/** Where reef and weed crowd the sea floor, 0..1. Broad smooth shapes with a nibbled edge. */
float reefAt(vec2 p, float nib) {
  float r = texture(tN, p * 0.026 + 0.13, 2.5).r * 0.72 + texture(tN, R1 * p * 0.061, 2.0).r * 0.28;
  return smoothstep(0.545, 0.60, r + nib + uZ.y * 0.09 - uZ.x * 0.02);
}

/** The bottom of the sea: rippled sand, beds of reef and weed standing off it, basalt near the vents. */
vec3 seabed(vec2 p) {
  vec4 b = N(R1 * p * 0.093), c = N(R2 * p * 0.21);
  float nib = (c.r - 0.5) * 0.10;
  float reef = reefAt(p, nib);
  vec2 dune = slope(texture(tN, p * 0.040 + 0.6, 1.5));
  float ripple = texture(tD, R1 * p * 0.10, 0.5).b - 0.5;
  vec3 col = mix(vec3(0.80, 0.74, 0.56), vec3(0.60, 0.62, 0.52), smoothstep(0.35, 0.65, b.r)) * (0.88 + ripple * 0.62);
  float sand = dot(normalize(vec3(-dune * 2.6, 1.0)), SUN);
  col *= clamp((sand - 0.61) * 1.5 + 1.0, 0.5, 1.6);
  // colonies: rounded heads of two sizes, each lit on its own shoulder and dark where it meets the next
  vec4 h1 = N(p * 0.105 + slope(c) * 0.02), h2 = N(R1 * p * 0.23 + 0.3);
  float head = 1.0 - h1.a, knob = 1.0 - h2.a;
  float e = 0.10;
  float lean = (N((p - vec2(e)) * 0.105 + slope(c) * 0.02).a - h1.a) * 2.2 + (N(R1 * (p - vec2(e * 0.5)) * 0.23 + 0.3).a - h2.a) * 0.9;
  float kind = N(p * 0.047 + 0.6).r;
  vec3 crust = mix(vec3(0.17, 0.35, 0.30), vec3(0.50, 0.46, 0.30), smoothstep(0.42, 0.50, kind));
  crust = mix(crust, vec3(0.62, 0.30, 0.32), smoothstep(0.56, 0.62, kind));
  crust = mix(crust, vec3(0.16, 0.42, 0.22), uZ.y * 0.75);
  crust *= (0.30 + 0.95 * smoothstep(0.35, 0.95, head) + 0.25 * knob) * clamp(1.0 - lean, 0.45, 1.9);
  vec3 basalt = vec3(0.24, 0.19, 0.18) * (0.35 + 1.1 * head + 0.35 * knob) * clamp(1.0 - lean, 0.4, 1.9);
  float cover = reefAt(p - vec2(0.42, 0.50), nib);
  col *= 1.0 - cover * 0.50;                         // the shadow a bed throws on the sand beside it
  col = mix(col, crust, reef);
  return mix(col, basalt, smoothstep(0.1, 0.6, uZ.z + (b.r - 0.5) * 0.4));
}

vec3 water(vec2 p, vec4 f, float sd) {
  vec2 off = p - uCam;
  float d = -sd;                                   // how far out from the nearest bank
  float fresh = uLand > 0.5 ? smoothstep(-0.4, 0.4, f.r - min(f.g, f.b)) : 0.0;
  float riverK = uLand > 0.5 ? smoothstep(0.4, -0.2, f.b - min(f.r, f.g)) : 0.0;
  d *= 1.0 + 5.0 * riverK;                          // a river is narrow, and deep for its width
  float deepK = smoothstep(0.0, mix(7.0, 3.6, fresh), d);
  // the surface: two wave trains crossing, or a current sliding downstream
  vec2 drift = uT * vec2(0.010, 0.006);
  vec4 w1 = N(p * 0.17 + drift), w2 = N(R1 * p * 0.29 - drift * 1.6);
  if (riverK > 0.01) {
    float e = 0.06;
    vec2 gr = vec2(texture(tF, (p + vec2(e, 0.0) - uField.xy) / uField.z).b, texture(tF, (p + vec2(0.0, e) - uField.xy) / uField.z).b) - f.b;
    vec2 dir = normalize(vec2(-gr.y, gr.x) + 1e-5); dir *= sign(dir.y + 1e-4);
    float t1 = fract(uT * 0.22), t2 = fract(uT * 0.22 + 0.5);
    vec2 q = p * vec2(0.34, 0.20);
    vec4 r1 = mix(N(q - dir * t1 * 0.30), N(q - dir * t2 * 0.30 + 0.37), abs(t1 * 2.0 - 1.0));
    w1 = mix(w1, r1, riverK); w2 = mix(w2, r1.rbga, riverK);
  }
  vec2 wave = slope(w1) + slope(w2) * 0.7;
  // the floor falls away with depth: farther down it shrinks and slides slower than the playfield
  float fall = uLand > 0.5 ? 1.0 + mix(0.9, 0.4, fresh) * deepK : 2.5;
  vec2 fp = uCam + off * fall + wave * (0.10 + 0.20 * deepK);
  vec3 bed = seabed(fp);
  if (uLand > 0.5) {
    vec3 sand = uS * vec3(0.70, 0.74, 0.78) * (0.90 + (texture(tD, R1 * fp * 0.17).b - 0.5) * 0.7);
    bed = mix(sand * (1.0 - 0.25 * riverK) / (0.95 + 0.85 * uLight) * 1.25, bed, smoothstep(0.5, mix(4.2, 2.6, fresh), d + (w1.r - 0.5)));
  }
  float sunK = uLight * (1.0 - uWinter * 0.7);
  bed *= 0.95 + 0.85 * sunK;
  bed += bed * caustic(fp * 0.9) * sunK * mix(1.0, 1.5, deepK) * smoothstep(0.1, 1.6, d) * (1.0 - riverK * 0.6);
  // the light coming back through the water: red goes first, haze fills in
  vec3 body = mix(uNear * 1.3, uDeep, 0.16 + 0.42 * smoothstep(-1.0, 1.0, off.y / uHalf.y));
  vec3 shoal = mix(vec3(0.12, 0.62, 0.66), vec3(0.14, 0.46, 0.44), fresh);
  body = mix(body, mix(vec3(0.03, 0.20, 0.26), vec3(0.06, 0.24, 0.24), riverK) * (0.4 + 0.6 * sunK), fresh);
  float column = uLand > 0.5 ? d : 7.0;
  vec3 absorb = exp(-(column + min(column, 0.8) * 1.2) * vec3(0.52, 0.14, 0.10) * mix(1.0, 1.35, fresh));
  float clear = clamp(0.42 + sunK * 0.56, 0.0, 0.92) * (1.0 - uZ.w * 0.55);
  vec3 seen = bed * mix(absorb, vec3(1.0), 0.10) * mix(vec3(1.0), uNear * 1.5 + 0.34, deepK * 0.85);
  float haze = mix(0.10, 1.0 - clear * 0.80, uLand > 0.5 ? smoothstep(0.0, mix(6.5, 4.0, fresh), column) : 1.0);
  vec3 col = mix(seen, mix(shoal * (0.35 + 0.65 * sunK), body, uLand > 0.5 ? smoothstep(0.2, mix(4.5, 3.0, fresh), column) : 1.0), haze);
  // shafts of light leaning through the open water
  float beam = N(vec2(off.x * 0.045 - off.y * 0.022 + uCam.x * 0.012, uT * 0.0035)).r;
  beam = smoothstep(0.54, 0.86, beam) * (0.75 - 0.55 * smoothstep(-1.0, 1.0, off.y / uHalf.y));
  col += (uNear * 0.8 + vec3(0.12, 0.20, 0.18)) * beam * deepK * smoothstep(0.08, 0.6, uLight) * 0.95;
  // hot seams in the rock around the vents
  if (uZ.z > 0.15) {
    float seam = smoothstep(0.05, 0.0, abs(N(fp * 0.060 + slope(w2) * 0.01).r - 0.5));
    float heat = smoothstep(0.25, 0.75, uZ.z) * smoothstep(0.42, 0.66, N(fp * 0.028 + 0.3).r);
    col += (vec3(1.0, 0.34, 0.07) * seam + vec3(1.0, 0.75, 0.35) * seam * seam * seam * 0.5) * heat * (0.55 + 0.2 * sin(uT * 0.9 + fp.x * 1.7));
  }
  // living light scattered over the abyssal plain
  if (uZ.w > 0.2) {
    vec4 s = N(fp * 0.10);
    float dotK = smoothstep(0.085, 0.0, s.a) * step(0.55, N(floor(fp * 1.6) * 0.137).r);
    col += vec3(0.16, 0.55, 0.85) * dotK * (0.5 + 0.5 * sin(uT * 0.8 + fp.x * 4.0 + fp.y * 7.0)) * uZ.w * 0.8;
  }
  // sky on the surface where the water is seen from above (the land eras)
  if (uLand > 0.5) {
    float spec = dot(normalize(vec3(-wave * 2.6, 1.0)), normalize(vec3(-0.34, -0.42, 0.84)));
    float glint = smoothstep(0.992, 1.0, spec);
    col += vec3(1.0, 0.97, 0.86) * glint * sunK * 0.12;
    col += vec3(0.55, 0.78, 0.82) * smoothstep(0.55, 0.85, w1.r * 0.55 + w2.r * 0.45) * 0.10 * sunK;
    // waves run in, stand up, and break to lace on the sand
    float surfK = 1.0 - fresh, foam = 0.0;
    vec4 fn = N(p * 0.41 + slope(w1) * 0.05);
    float bub = N(R2 * p * 0.95).a;
    for (int i = 0; i < 3; i++) {
      float ph = fract(uT * 0.085 + float(i) / 3.0), q = 1.0 - ph;
      float front = d - 2.3 * q * q - (N(p * 0.09 + float(i) * 0.31).r - 0.5) * (0.5 + 0.9 * ph) - (fn.r - 0.5) * 0.22;
      float life = smoothstep(0.0, 0.25, ph) * smoothstep(1.0, 0.72, ph);
      float crest = smoothstep(-0.02, 0.03, front) * smoothstep(0.13, 0.03, front);
      float trail = smoothstep(0.0, 0.05, front) * smoothstep(0.85, 0.0, front) * smoothstep(0.42, 0.75, bub + (fn.r - 0.5) * 0.7);
      foam += (crest * (0.30 + 0.75 * fn.r) + trail * 0.26) * life;
      col *= 1.0 - smoothstep(-0.16, 0.0, front) * smoothstep(0.02, -0.02, front) * life * 0.20 * surfK;
    }
    foam *= surfK;
    // still water only laps
    float lap = smoothstep(0.075, 0.02, abs(d - 0.09 - 0.05 * sin(uT * 0.9 + fn.r * 9.0))) * (0.35 + 0.5 * fn.r);
    foam += lap * mix(0.75, 0.6, fresh);
    // white water where the river runs quickest
    foam += riverK * smoothstep(0.66, 0.84, w1.r + (bub - 0.5) * 0.25) * smoothstep(0.0, 0.5, d) * 0.22;
    col = mix(col, vec3(0.93, 1.0, 1.0) * (0.60 + 0.40 * sunK), clamp(foam, 0.0, 0.92));
  }
  return col;
}

/** Darkfield water: volumes of fluid turning over at three depths, lit from the condenser. */
vec3 micro(vec2 p) {
  vec2 off = p - uCam;
  vec2 scr = off / uHalf;
  vec2 q1 = uCam * 0.16 + off * 0.55, q2 = uCam * 0.34 + off * 0.9, q3 = uCam * 0.62 + off;
  vec2 rise = vec2(0.0, uT * 0.02) * uZ.z;
  vec2 w1 = slope(N(q1 * 0.055 + uT * 0.0016)), w2 = slope(N(q2 * 0.09 - uT * 0.0021));
  float far = N(q1 * 0.105 + w1 * 0.42 + rise + uT * 0.0012).r;
  float mid = N(R1 * q2 * 0.13 + w2 * 0.38 + rise * 1.6 - uT * 0.0017).r;
  float near = N(R2 * q3 * 0.19 + (w1 + w2) * 0.30 + rise * 2.2).r;
  float disc = exp(-dot(scr - vec2(-0.12, -0.28), scr - vec2(-0.12, -0.28)) * 0.62);
  float vol = smoothstep(0.30, 0.82, far * 0.55 + mid * 0.45);
  vec3 hue = uNear / max(0.08, max(uNear.r, max(uNear.g, uNear.b)));
  vec3 col = mix(uDeep * 0.85, uNear * 1.75, vol * (0.30 + 0.80 * disc) + disc * 0.26);
  // the lit rims of each volume give it an edge and a far side
  float rim = smoothstep(0.085, 0.0, abs(mid - 0.56)) * smoothstep(0.4, 0.75, far);
  float curl = dot(w2, vec2(-0.7, -0.7));
  col += hue * (rim * 0.07 + max(0.0, curl) * 0.75 * vol) * (0.35 + 0.65 * uLight) * (0.4 + disc);
  col *= 1.0 - smoothstep(0.52, 0.80, near) * 0.34;
  // fibres of slime strung through the depths
  float fib = smoothstep(0.018, 0.0, abs(N(R1 * q2 * 0.075 + w1 * 0.22).r - 0.52)) * smoothstep(0.45, 0.7, mid);
  col += hue * fib * 0.11 * (0.3 + uLight);
  // a faint caustic where sunlight reaches
  col += hue * caustic(q2 * 1.5) * smoothstep(0.35, 1.0, uLight) * 0.16 * (0.5 + disc);
  // convection over the vents, embers of light in the abyss
  col += vec3(1.0, 0.36, 0.10) * smoothstep(0.58, 0.86, mid * 0.6 + near * 0.5) * uZ.z * 0.24;
  col += vec3(0.20, 0.32, 0.85) * smoothstep(0.55, 0.9, far) * uZ.w * 0.26 * (0.35 + disc);
  return col;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uRes;
  vec2 p = uCam + (uv * 2.0 - 1.0) * uHalf;
  vec3 col;
  if (uMicro > 0.5) col = micro(p);
  else if (uLand < 0.5) col = water(p, vec4(-9.0), -9.0);
  else {
    vec4 f = texture(tF, (p - uField.xy) / uField.z);
    float sd = min(f.r, min(f.g, f.b));
    // a ragged waterline (a few hundredths of a band: the simulation's line stays true)
    float line = sd + (N(p * 0.33).r - 0.5) * 0.16;
    float aa = max(fwidth(line), 0.004);
    float k = smoothstep(-aa, aa, line);
    vec3 a = vec3(0.0), b = vec3(0.0);
    // beaches: broad by the sea, narrower round a lake, a strip along a river
    if (k > 0.0) a = land(p, max(min(f.r, min(f.g * 1.5, f.b * 3.4)) + line - sd, 0.0), f.a);
    if (k < 1.0) b = water(p, f, min(line, -0.001));
    col = mix(b, a, k);
  }
  // dither: no bands in the dark gradients
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  frag = vec4(col + (n - 0.5) / 160.0, 1.0);
}`;
