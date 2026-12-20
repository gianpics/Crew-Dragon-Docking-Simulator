/*
 *    Crew Dragon Docking Simulator
 *
 *       Gianpiero Tovo 
 */


// Interface info visibility flags
var showHelpInfo = false;
var showDebugInfo = false;

const INSTRUCTIONS_STRING = 
`
..::: Key Assignments :::..

Position Controls
[Q]  Move Backward / Roam Down
[E]  Move Forward / Roam Up
[W / A / S / D]  Move Up / Left / Down / Right

Rotation Controls
[NumPad 8 / 2] or [I / K]  Pitch
[NumPad 4 / 6] or [J / L]  Yaw
[NumPad 7 / 9] or [← / →]  Roll

Functions
[C]   Change View
[O]   Toggle Hatch
[R]   Reload Game
[1]   Toggle Debug Info
[ESC] Release Mouse Pointer
`;

const STARTING_STRING = 
`
Pilot the Crew Dragon spacecraft along the final approach
to the International Space Station's docking port.

Open the ship's hatch before contact
and keep position and attitude values below 0.3 for a successful mission.
`;

// Assets paths
const dragonBodyPath = "./resources/models/Crew_Body.obj";
const dragonBodyTexturePath = "./resources/models/Crew_Body_Atlas.png";
const dragonNosePath = "./resources/models/Crew_Nose.obj";
const dragonNoseTexturePath = "./resources/models/Crew_Nose_Atlas.png";
const earthPath = "./resources/models/Earth.obj";
const earthTexturePath = "./resources/models/flat_earth03.jpg";
const issPath  = "./resources/models/ISS_Station.obj";
const issTexturePath = "./resources/models/ISS_Atlas.jpg";
const skydomeImagePath = "./resources/models/deep_starmap_2020_4k.jpg";

// HUD
const hudRingImagePath = "./resources/images/hud-ring.png";
const hudRingInnerImagePath = "./resources/images/hud-ring-inner.png";
const HUD_MOBILE_SCALE_FULLSCREEN = 0.85;       // fullscreen
const HUD_MOBILE_SCALE_WINDOWED = 0.95;         // non-fullscreen
const HUD_RING_MOBILE_SCALE_FULLSCREEN = 0.7;   // fullscreen
const HUD_RING_MOBILE_SCALE_WINDOWED = 0.85;    // non-fullscreen
const HUD_RING_SIZE = 570;
const HUD_TEXT_OFFSET = 23;

// Misc constants
const GREY_COLOR = [0.7, 0.7, 0.7];
const ORIGIN = [0, 0, 0];
const SUN_LIGHT_DIRECTION = m4.normalize([0.5, 1, 1]); // pointing TOWARD the sun

// Entites initial setup
const DRAGON_INIT_POSITION = [40, 0, 0];
const DRAGON_INIT_ROTATION = [degToRad(90), degToRad(0), degToRad(90)];
const NOSE_INIT_POSITION = [0, 3.72325, -1.10808];    // WebGL Y-Up, Z inverted (Blender Z-Up)
const DOCKING_NOSE_OFFSET = 4.7; // distance from dragonBody.position (mesh origin) to the physical nose tip
const EARTH_INIT_POSITION = [0, -1150, 0];
const EARTH_INIT_ROTATION = [Math.PI / 2, 1.5, 0];
const EARTH_ROTATION_INCREMENT = 0.0002;
const DRAGON_START_POSITION_MAX_OFFSET = [3, 8, 8];  // m, max random offset applied per axis at start
const DRAGON_START_ROTATION_MAX_OFFSET = 10;        // degrees, max random offset applied per axis at start
const ISS_INIT_POSITION = [0, 0, 0];
const ISS_INIT_ROTATION = [degToRad(0), degToRad(90), degToRad(0)];

// Reference frame used to evaluate the mission accuracy.
// Position is split into approach distance and lateral offset, and the attitude into pitch and yaw.
// Derived from the docking corridor, const because the station doesn't move.
const targetForward = m4.normalize(m4.subtractVectors(ISS_INIT_POSITION, DRAGON_INIT_POSITION)); // where the ship must point when aligned
const WORLD_UP = [0, 1, 0];
const worldUpAlongAxis = m4.dot(WORLD_UP, targetForward);
const targetUp = m4.normalize(m4.subtractVectors(WORLD_UP, targetForward.map(c => c * worldUpAlongAxis)));
const targetRight = m4.normalize(m4.cross(targetUp, targetForward));

// Camera configs
const FREE_CAMERA_SPEED = 8.0;
const FREE_CAMERA_TILT_DOWNWARD = 0.3; // rad
const CAMERA_COCKPIT_OFFSET = [5, 0];  // Cockpit view camera offset, to appear on spacecraft's nose
const CAMERA_FREE_OFFSET = [15, 3]; // Free view camera init position offset, to appear behind spacecraft
const CAMERA_PANORAMA_POSITION = [30, 30, 30];
const CAMERA_MODE = {
   COCKPIT: 'cockpit',
   FREE: 'free'
}
var cameraMode = CAMERA_MODE.FREE;

// Station hatch billboard marker
const DOCKING_MARKER_OFFSET = 0.7;   // m
const DOCKING_MARKER_SIZE = 0.4;     // m
const DOCKING_MARKER_COLOR = [0.0, 1.0, 0.0];

// Docking thresholds
// Common threshold value is 0.3 (interpreted as meters for distance measures, degrees for angular measures)
var rangeToStation;  // distance from spacecraft's nose (position including DOCKING_NOSE_OFFSET) to station's hatch
const DOCKING_THRESH = 0.3;   // figure shown to the player
const DOCKING_TOLERANCE = DOCKING_THRESH + 0.05; // decimal rounding for tolerance
const LATERAL_THRESH = DOCKING_TOLERANCE; // m, per axis
const YAW_THRESH = degToRad(DOCKING_TOLERANCE);
const PITCH_THRESH = degToRad(DOCKING_TOLERANCE);
const RATE_THRESH = DOCKING_THRESH; // m/s
const DISTANCE_THRESH = 130.0;
const HATCH_RANGE_OPENING_THRESH = 4.0; // m

// Updated docking errors
var yawError = 0.0;
var pitchError = 0.0;
var lateralError = 0.0; // distance from the docking axis for proximity checks
var lateralUpError = 0.0;  // lateral offsets split per axis
var lateralRightError = 0.0;
var distanceToStation = 0.0;  // distance from spacecraft's position (geometrical center) to station's position (hatch center)

// Controls configs
const MOUSE_SENSITITY = 0.002;
const PULSE_POSITION_DELTA = 0.05;
const PULSE_ROTATION_DELTA = degToRad(0.3);
var dragonVelocity = [0, 0, 0];
var dragonAngularVelocity = [0, 0, 0];

// Game states
const GAME_STATUS = {
   STARTING: 'starting',
   ONGOING: 'ongoing',
   SUCCESS: 'success',
   FAILED_DOCKING: 'failed_docking',
   FAILED_HATCH_CLOSED: 'failed_hatch_closed',
   FAILED_ESCAPED_BOUNDARIES: 'failed_escaped_boundaries'
}
var gameStatus;

// Misc
var hudAssetsLoaded = false;
var isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches; // looks for devices where hover is not available and input mechanism is not precise

// Scene entities
var entitiesList = [];
var dragonNose;
var dragonBody;
var station;
var earthEntity;

var noseAnimationController;


/* ============== Classes ==================== */

/**
 * Holds geometrical and texture data to represent a visual object that will be added to the scene.
 */
class Entity {
   constructor() {
      this.vertexBuffer = null;
      this.vertexCount = 0;
      this.normalsBuffer = null;
      this.uvBuffer = null;
      this.texture = null;
      this.position = [0, 0, 0];
      this.rotation = [0, 0, 0]; // radians for every axis
      this.meshOffset = [0, 0, 0]; // radians, corrects original file orientation
      this.scale = [1, 1, 1];
      this.parent = null;  // reference to parent entity, will be used to apply parent's transformation
      this.visible = true; // controls whether the entity will be rendered on the scene, position is still updated every frame
      this.color = GREY_COLOR; // used when the entity has no texture
      this.drawMode = gl.TRIANGLES;
      this.billboard = false; // when set to true the entity always faces the camera, used by the dockingMarker entity
   }

   /**
    * Returns entity's model matrix.
    */
   getModelMatrix() {
      var mo_matrix = m4.identity();

      // billboard entities take their orientation from the camera
      // use lookAt to keep the XY plane facing the view
      if(this.billboard) {
         mo_matrix = m4.lookAt(this.position, eyePosition, [0, 1, 0]);
         m4.scale(mo_matrix, this.scale[0], this.scale[1], this.scale[2], mo_matrix);
         return mo_matrix;
      }

      // applies parent's transformation
      if(this.parent){
         m4.multiply(this.parent.getModelMatrix(), mo_matrix, mo_matrix);
      }

      m4.translate(mo_matrix, this.position[0], this.position[1], this.position[2], mo_matrix);

      // visual rotation correction
      m4.xRotate(mo_matrix, this.meshOffset[0], mo_matrix);
      m4.yRotate(mo_matrix, this.meshOffset[1], mo_matrix);
      m4.zRotate(mo_matrix, this.meshOffset[2], mo_matrix);

      // user controlled rotation
      m4.xRotate(mo_matrix, this.rotation[0], mo_matrix);
      m4.yRotate(mo_matrix, this.rotation[1], mo_matrix);
      m4.zRotate(mo_matrix, this.rotation[2], mo_matrix);

      m4.scale(mo_matrix, this.scale[0], this.scale[1], this.scale[2], mo_matrix);

      return mo_matrix;
   }
}

/**
 * Collects data useful to animate the spacecraft's nose.
 */
class NoseAnimationSettings {
   static DURATION = 7000;             // ms
   static DESIRED_OPEN_ANGLE = -120;   // degrees
   static DESIRED_CLOSED_ANGLE = 0;    // degrees

   constructor() {
      this.active = false;
      this.startTime = 0;
      this.startAngle = 0;
      this.endAngle = 0;
      this.open = false;
   }
   
   /**
    * Toggles and sets parameters for spacecraft's nose animation.
    */
   toggleNose() { 
      if(gameStatus != GAME_STATUS.ONGOING || this.active) return;

      this.active = true;
      this.startTime = performance.now();

      if (this.open) {
         this.startAngle = NoseAnimationSettings.DESIRED_OPEN_ANGLE;
         this.endAngle = NoseAnimationSettings.DESIRED_CLOSED_ANGLE;
      } else {
         this.startAngle = NoseAnimationSettings.DESIRED_CLOSED_ANGLE;
         this.endAngle = NoseAnimationSettings.DESIRED_OPEN_ANGLE;
      }
      
      this.open = !this.open;
   }

   /**
    * Performs animation on the entity.
    * Used to rotate spacecraft's nose entity.
    */
   animate(entity, now) {
      var elapsedTime = now - this.startTime;
      var t = elapsedTime / NoseAnimationSettings.DURATION;

      if(t >= 1.0) {
         t = 1.0;
         this.active = false;
      }

      t = t * t * (3 - 2 * t); // easing for smoother animation

      var angle = this.startAngle + (this.endAngle - this.startAngle) * t;

      entity.rotation[0] = degToRad(angle);  // rotation on X axis
   }
};

/**
 * Returns the spacecraft's Forward normalized vector.
 */
function getDragonForward() {
   var m = m4.identity();

   // includes meshOffset, same as getModelMatrix()
   m4.xRotate(m, dragonBody.meshOffset[0], m);
   m4.yRotate(m, dragonBody.meshOffset[1], m);
   m4.zRotate(m, dragonBody.meshOffset[2], m);

   m4.xRotate(m, dragonBody.rotation[0], m);
   m4.yRotate(m, dragonBody.rotation[1], m);
   m4.zRotate(m, dragonBody.rotation[2], m);
   var fx = m[4], fy = m[5], fz = m[6]; // column 1 (local axis +Y = spacecraft nose)
   var len = Math.sqrt(fx*fx + fy*fy + fz*fz);
   return [fx/len, fy/len, fz/len];
}

/**
 * Returns the spacecraft's Up normalized vector.
 */
function getDragonUp() {
   var m = m4.identity();

   m4.xRotate(m, dragonBody.meshOffset[0], m);
   m4.yRotate(m, dragonBody.meshOffset[1], m);
   m4.zRotate(m, dragonBody.meshOffset[2], m);

   m4.xRotate(m, dragonBody.rotation[0], m);
   m4.yRotate(m, dragonBody.rotation[1], m);
   m4.zRotate(m, dragonBody.rotation[2], m);

   var ux = -m[8], uy = -m[9], uz = -m[10]; // column 2 negated (local axis -Z)
   var len = Math.sqrt(ux*ux + uy*uy + uz*uz);
   return [ux/len, uy/len, uz/len];
}

/**
 * Returns the Station's Forward normalized vector.
 */
function getStationForward() {
   var m = m4.identity();

   m4.xRotate(m, station.rotation[0], m);
   m4.yRotate(m, station.rotation[1], m);
   m4.zRotate(m, station.rotation[2], m);
   var fx = m[4], fy = m[5], fz = m[6]; // column 1 (local axis +Y
   var len = Math.sqrt(fx*fx + fy*fy + fz*fz);
   return [fx/len, fy/len, fz/len];
}

/**
 * Returns the Station's Up normalized vector.
 */
function getStationUp() {
   var m = m4.identity();

   m4.xRotate(m, station.rotation[0], m);
   m4.yRotate(m, station.rotation[1], m);
   m4.zRotate(m, station.rotation[2], m);

   var ux = -m[8], uy = -m[9], uz = -m[10]; // column 2 negated (local axis -Z)
   var len = Math.sqrt(ux*ux + uy*uy + uz*uz);
   return [ux/len, uy/len, uz/len];
}

/**
 * Loads scene entities.
 */
async function sceneSetup() {
   await loadEntities();

   await loadInterfaceAssets();
}

/**
 * Loads the scene objects asynchronously.
 */
async function loadEntities() {
   var totalVertex = 0;

   // Earth
   console.log("Earth");
   earthEntity = await loadFile(earthPath, earthTexturePath);
   earthEntity.position = EARTH_INIT_POSITION;
   earthEntity.rotation = EARTH_INIT_ROTATION;
   entitiesList.push(earthEntity);
   totalVertex += earthEntity.vertexCount;

   // Crew Dragon Body
   console.log("Dragon Body");
   dragonBody = await loadFile(dragonBodyPath, dragonBodyTexturePath);
   dragonBody.position = DRAGON_INIT_POSITION;
   dragonBody.meshOffset = DRAGON_INIT_ROTATION;
   dragonBody.visible = false; // hide during starting screen
   entitiesList.push(dragonBody);
   totalVertex += dragonBody.vertexCount;

   // Crew Dragon Nose
   console.log("Dragon Nose");
   dragonNose = await loadFile(dragonNosePath, dragonNoseTexturePath);
   dragonNose.parent = dragonBody;
   dragonNose.position = NOSE_INIT_POSITION;
   dragonNose.rotation[0] = degToRad(NoseAnimationSettings.DESIRED_CLOSED_ANGLE);
   noseAnimationController = new NoseAnimationSettings();
   entitiesList.push(dragonNose);
   totalVertex += dragonNose.vertexCount;

   console.log("Station");
   station = await loadFile(issPath, issTexturePath);
   station.position = ISS_INIT_POSITION;
   station.rotation = ISS_INIT_ROTATION;
   entitiesList.push(station);
   totalVertex += station.vertexCount;


   // marker is placed right in front of the station's hatch
   dockingMarker = createDockingMarker();
   dockingMarker.visible = false;
   dockingMarker.position = [
      station.position[0] - targetForward[0] * DOCKING_MARKER_OFFSET,
      station.position[1] - targetForward[1] * DOCKING_MARKER_OFFSET,
      station.position[2] - targetForward[2] * DOCKING_MARKER_OFFSET
   ];
   entitiesList.push(dockingMarker);

   console.log("Total vertices loaded: " + totalVertex);
}

/**
 * Change spacecraft's position and rotation applying random offsets.
 */
function setStartingPosition() {

   dragonBody.position = [
      DRAGON_INIT_POSITION[0] + randomValue(DRAGON_START_POSITION_MAX_OFFSET[0]),
      DRAGON_INIT_POSITION[1] + randomValue(DRAGON_START_POSITION_MAX_OFFSET[1]),
      DRAGON_INIT_POSITION[2] + randomValue(DRAGON_START_POSITION_MAX_OFFSET[2])
   ];

   dragonBody.rotation = [
      degToRad(randomValue(DRAGON_START_ROTATION_MAX_OFFSET)),
      degToRad(randomValue(DRAGON_START_ROTATION_MAX_OFFSET)),
      degToRad(randomValue(DRAGON_START_ROTATION_MAX_OFFSET))
   ];
}

/**
 * Load HUD's assets aynchronously.
 */
async function loadInterfaceAssets() {
   try {
      hudRingImg = await loadImageAsync(hudRingImagePath);
      hudRingInnerImg = await loadImageAsync(hudRingInnerImagePath);
      hudAssetsLoaded = true;
      console.log("HUD images loaded successfully");
   } catch (error) {
      console.error(error);
   }
}

/**
 * Aynchronously loads and image and returns a Promise.
 */
async function loadImageAsync(src) {
   return new Promise((resolve, reject) => {
      var img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Image couldn't be loaded: " + src));
      img.src = src;
   });
}

/**
 * Asynchronously loads an OBJ file and its texture.
 */
async function loadFile(filePath, texturePath) {

   const response = await fetch(filePath);
   const text = await response.text();

   var mesh = new subd_mesh();
   var data = glmReadOBJ(text,mesh);
   mesh = data.mesh;
   var entity = new Entity();

   // process geometry
   var vertex = [];
   var normals = [];
   var uvs = [];
   mesh.face.slice(1).map(f => {
      for(var i = 0; i < 3; i++){
         var v = mesh.vert[f.vert[i]];
         vertex.push(v.x, v.y, v.z);
         var n = mesh.normal[f.normalVertexIndex[i]];
         normals.push(n.i, n.j, n.k);
         var tc = mesh.textCoords[f.textCoordsIndex[i]];
         if (!tc) tc = {u: 0, v: 0};
         uvs.push(tc.u, 1.0 - tc.v);   // WebGL UV origin is at top-left (OBJ bottom-left)
      }
   });
   entity.vertexCount = vertex.length / 3;

   // vertex buffer
   entity.vertexBuffer = gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER, entity.vertexBuffer);
   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertex), gl.STATIC_DRAW);

   // normals buffer
   entity.normalsBuffer = gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER, entity.normalsBuffer);
   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);

   // uv buffer is created even without a texture because vertex shader always reads a_texCoord
   entity.uvBuffer = gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER, entity.uvBuffer);
   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uvs), gl.STATIC_DRAW);

   // process texture
   if(texturePath) {
      var texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
      var image = new Image();
      image.onload = function() {
         console.log("Texture loaded:", image.width, image.height);
         gl.bindTexture(gl.TEXTURE_2D, texture);
         gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
         gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
         gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
         gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      };
      image.src = texturePath;
      entity.texture = texture;
   }

   console.log("Loaded file with " + entity.vertexCount + " vertices");

   return entity;
}

/**
 * Build docking marker that will be drawn as a line loop.
 */
function createDockingMarker() {
   var entity = new Entity();

   var vertices = [
       0,  1, 0,
       1,  0, 0,
       0, -1, 0,
      -1,  0, 0 ];

   // normals defined along the light direction to keep the marker at constant brightness.
   // at render time, identity model matrix is used.
   var normals = [];
   for(var i = 0; i < 4; i++) {
      normals.push(SUN_LIGHT_DIRECTION[0], SUN_LIGHT_DIRECTION[1], SUN_LIGHT_DIRECTION[2]);
   }

   entity.vertexBuffer = gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER, entity.vertexBuffer);
   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);

   entity.normalsBuffer = gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER, entity.normalsBuffer);
   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(normals), gl.STATIC_DRAW);

   // declaring an empty buffer because a_texCoord is always read by the vertex shader
   entity.uvBuffer = gl.createBuffer();
   gl.bindBuffer(gl.ARRAY_BUFFER, entity.uvBuffer);
   gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0, 0,0, 0,0, 0,0]), gl.STATIC_DRAW);

   entity.vertexCount = vertices.length / 3;
   entity.drawMode = gl.LINE_LOOP;
   entity.billboard = true;
   entity.color = DOCKING_MARKER_COLOR;
   entity.scale = [DOCKING_MARKER_SIZE, DOCKING_MARKER_SIZE, 1];

   return entity;
}

/**
 * Initialize scene objects and camera asynchronously.
 */
async function init(){
   drawLoadingText();

   await sceneSetup();

   // Set spacecraft's random starting position
   setStartingPosition();

   // Set init camera position
   setCameraPanoramaLocation();

   // Start game
   setTouchPadsVisibility(false);
   gameStatus = GAME_STATUS.STARTING;

   time_old = performance.now();
   window.requestAnimationFrame(render);
}


/*============= Creating a canvases ======================*/ 

// WebGL canvas
var canvas = document.getElementById('myCanvas');
gl = canvas.getContext('webgl');

// Touch controls overlay
var touchControls = document.getElementById('touchControls');

// 2D Interface canvas
var interfaceCanvas = document.getElementById('hudCanvas');
var ctx = interfaceCanvas.getContext('2d');
var centerX, centerY;
var fullscreenActive, hudScale, ringScale;
var ringWidth, ringHeight, verticalTextOffset, horizontalTextOffset;

var hudRingImg = null;
var hudRingInnerImg = null;

/*========== Skydome geometry ==========*/
var verticesSkydome = [
-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1, -1,-1,-1, -1,1,-1, -1, 1,1, -1,-1,1,
1,-1,-1, 1,1,-1, 1,1,1, 1,-1,1, -1,-1,-1, -1,-1,1, 1,-1,1, 1,-1,-1, -1,1,-1, -1,1,1, 1,1,1, 1,1,-1,];
var indicesSkydome = [
0,1,2, 0,2,3, 4,5,6, 4,6,7, 8,9,10, 8,10,11, 12,13,14, 12,14,15, 16,17,18, 16,18,19, 20,21,22, 20,22,23 ];
// Create and store data into vertex buffer 
var vertex_buffer_skydome = gl.createBuffer (); 
gl.bindBuffer(gl.ARRAY_BUFFER, vertex_buffer_skydome); 
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verticesSkydome), gl.STATIC_DRAW);

//C reate and store data into index buffer
var index_buffer_skydome = gl.createBuffer(); 
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index_buffer_skydome); 
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indicesSkydome), gl.STATIC_DRAW); 

/*=================== SHADERS =================== */

//usa libreria webgl-utilis.js
var shaderprogram = webglUtils.createProgramFromScripts(gl, ["vertex-shader", "fragment-shader"]);

// Programma per lo Skybox
var skyboxProgram = webglUtils.createProgramFromScripts(gl, ["skybox-vertex", "skybox-fragment"]);

// Nel JS, cerca il nome esatto usato nell'HTML
var a_skyPositionLocation = gl.getAttribLocation(skyboxProgram, "a_position");
var u_skyViewProjLocation = gl.getUniformLocation(skyboxProgram, "u_viewProjection");
var u_skyTextureLocation = gl.getUniformLocation(skyboxProgram, "u_skyTexture");


var _texCoord = gl.getAttribLocation(shaderprogram, "a_texCoord");
var _texture = gl.getUniformLocation(shaderprogram, "u_texture");
var _useTexture = gl.getUniformLocation(shaderprogram, "u_useTexture");
    
/*======== Associating attributes to vertex shader =====*/
var _Pmatrix = gl.getUniformLocation(shaderprogram, "Pmatrix"); 
var _Vmatrix = gl.getUniformLocation(shaderprogram, "Vmatrix"); 
var _Mmatrix = gl.getUniformLocation(shaderprogram, "Mmatrix");

//gl.bindBuffer(gl.ARRAY_BUFFER, vertex_buffer);
var _position = gl.getAttribLocation(shaderprogram, "position"); 
gl.vertexAttribPointer(_position, 3, gl.FLOAT, false,0,0); 
gl.enableVertexAttribArray(_position);

var _normal = gl.getAttribLocation(shaderprogram, "a_normal");
var _normalMatrix = gl.getUniformLocation(shaderprogram, "u_normalMatrix");

var _lightDirection = gl.getUniformLocation(shaderprogram, "u_lightDirection");


//gl.bindBuffer(gl.ARRAY_BUFFER, color_buffer);
var _color = gl.getUniformLocation(shaderprogram, "u_color"); 
gl.vertexAttribPointer(_color, 3, gl.FLOAT, false,0,0); 
gl.enableVertexAttribArray(_color);

gl.useProgram(shaderprogram);   

function degToRad(d) {
   return d * Math.PI / 180;
}

function radToDeg(r) {
   return r * 180 / Math.PI;
}

// force radians angles into [-PI, PI] interval for accumulated rotation
function normalizeAngle(a) {
   return ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
}

/**
 * Returns a random value between [-limit, +limit].
 */
function randomValue(limit) {
   return (Math.random() * 2 - 1) * limit;
}


//usa libreria m4.js per definire proj_matrix
var THETA = 0.0, PHI = 0.0, D = 5;
var keys = {};
var cameraPos = ORIGIN;
var eyePosition = [0, 0, 0]; // camera world position of the current view, used by billboard
var proj_matrix = m4.identity();
var view_matrix = m4.identity();

function updateCanvasSize() {
   canvas.width = window.innerWidth;
   canvas.height = window.innerHeight;
   gl.viewport(0, 0, canvas.width, canvas.height);

   if (interfaceCanvas) {
      interfaceCanvas.width = window.innerWidth;
      interfaceCanvas.height = window.innerHeight;
   }
   
   var aspect = canvas.width / canvas.height;
   var zNear = 0.1;
   var zFar = 10000;
   var fov = 40;
   proj_matrix = m4.perspective(degToRad(fov), aspect, zNear, zFar);

   updateInterfaceLayout();
}

/**
 * Draw loading text at scene initialization.
 */
function drawLoadingText() {
   ctx.fillStyle = "white";
   ctx.shadowColor = "white";
   ctx.shadowBlur = 6;
   ctx.font = (14 * hudScale) + 'px monospace';
   ctx.textAlign = 'center';
   ctx.textBaseline = 'middle';
   ctx.fillText("Loading...", centerX, centerY);
   ctx.shadowBlur = 0;
}


/**
 * Compute the interface layout parameters.
 * Updated at screensize change.
 */
function updateInterfaceLayout() {
   centerX = interfaceCanvas.width / 2;
   centerY = interfaceCanvas.height / 2;

   fullscreenActive = document.fullscreenElement;
   hudScale = isTouchDevice ? (fullscreenActive ? HUD_MOBILE_SCALE_FULLSCREEN : HUD_MOBILE_SCALE_WINDOWED) : 1;
   ringScale = isTouchDevice ? (fullscreenActive ? HUD_RING_MOBILE_SCALE_FULLSCREEN : HUD_RING_MOBILE_SCALE_WINDOWED) : 1;
   ringWidth = HUD_RING_SIZE * ringScale;
   ringHeight = HUD_RING_SIZE * ringScale;
   verticalTextOffset = HUD_TEXT_OFFSET * ringScale;
   horizontalTextOffset = HUD_TEXT_OFFSET * ringScale;
}

window.addEventListener('resize', updateCanvasSize);
document.addEventListener('fullscreenchange', updateInterfaceLayout);

updateCanvasSize();

/*================= Mouse events ======================*/

// Cattura il mouse al click per la navigazione FPS
canvas.addEventListener('click', () => {
   canvas.requestPointerLock();
});

window.addEventListener('mousemove', (e) => {
   if (document.pointerLockElement === canvas && cameraMode == CAMERA_MODE.FREE && gameStatus != GAME_STATUS.STARTING) {
      THETA += e.movementX * MOUSE_SENSITITY;
      PHI -= e.movementY * MOUSE_SENSITITY;

      // Limita la rotazione verticale per non capovolgersi
      var maxPitch = Math.PI / 2 - 0.01;
      PHI = Math.max(-maxPitch, Math.min(maxPitch, PHI));
   }
});

/**
 * Key press and touch input handling.
 * Keyboard keys are processed as navigation commands only when in Cockpit View.
 * When using touch screen device (isTouchScreenDevice = true), the left pad always pilots the ship.
 */
function handleActionKey(key, isTouchScreenDevice) {
   if(key == 'space' && gameStatus == GAME_STATUS.STARTING) 
   {
      startGame();
   }
   else if (key == 'keyo' && gameStatus == GAME_STATUS.ONGOING) 
   {
      noseAnimationController.toggleNose();
   }
   else if (key == 'keyr') 
   {
      window.location.reload();
   }
   else if (key == 'keyc' && gameStatus == GAME_STATUS.ONGOING) 
   {
      toggleCameraMode();
   }
   else if ((isTouchScreenDevice || cameraMode == CAMERA_MODE.COCKPIT)
      && gameStatus != GAME_STATUS.STARTING) 
   {
      handleDragonMovements(key);
   }
}

/*================= Keyboard events ======================*/
window.addEventListener('keydown', (e) => {
   if (e.repeat) return;
   var key = e.code.toLowerCase();

   if (key == 'minus') { 
      e.preventDefault(); // prevent browser functions (e.g. Quick Find on Firefox)
      showHelpInfo = !showHelpInfo;
   } else if (key == 'digit1') {
      showDebugInfo = !showDebugInfo;
   }

   keys[key] = true;

   handleActionKey(key);
});
window.addEventListener('keyup', (e) => { keys[e.code.toLowerCase()] = false; });

/*================= Touch events ======================*/

// Crew Dragon movement controls, event handling is consistent to keyboard controls
document.querySelectorAll('.touch-btn[data-key]').forEach((btn) => {
   btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      handleActionKey(btn.dataset.key, true);
   }, { passive: false });
});

function toggleFullscreen() {
   if (document.fullscreenElement) {
      document.exitFullscreen();
   } else {
      document.documentElement.requestFullscreen().catch(() => {});
   }
}

var fullscreenBtn = document.getElementById('btn-fullscreen');
if (fullscreenBtn) {
   fullscreenBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      toggleFullscreen();
   }, { passive: false });
}

// Drag-to-look on mobile main canvas
var touchLookId = null;
var touchLookLastX = 0;
var touchLookLastY = 0;

canvas.addEventListener('touchstart', (e) => {
   // tap to start
   if (gameStatus == GAME_STATUS.STARTING) {
      startGame();
      return;
   }

   if (cameraMode != CAMERA_MODE.FREE || touchLookId != null) return;
   var t = e.changedTouches[0];
   touchLookId = t.identifier;
   touchLookLastX = t.clientX;
   touchLookLastY = t.clientY;
}, { passive: true });

canvas.addEventListener('touchmove', (e) => {
   if (touchLookId === null) return;
   if (gameStatus == GAME_STATUS.STARTING) return;
   for (var t of e.changedTouches) {
      if (t.identifier !== touchLookId) continue;

      var dx = t.clientX - touchLookLastX;
      var dy = t.clientY - touchLookLastY;
      touchLookLastX = t.clientX;
      touchLookLastY = t.clientY;

      THETA += dx * MOUSE_SENSITITY;
      PHI -= dy * MOUSE_SENSITITY;
      var maxPitch = Math.PI / 2 - 0.01;
      PHI = Math.max(-maxPitch, Math.min(maxPitch, PHI));
   }
}, { passive: true });

function releaseTouchLook(e) {
   for (var t of e.changedTouches) {
      if (t.identifier === touchLookId) touchLookId = null;
   }
}
canvas.addEventListener('touchend', releaseTouchLook);
canvas.addEventListener('touchcancel', releaseTouchLook);


/** Texture */
var skyTexture = gl.createTexture();
var skyImage = new Image();
skyImage.onload = function() {
   gl.bindTexture(gl.TEXTURE_2D, skyTexture);
   gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, skyImage);
   
   // Parametri fondamentali per non vedere righe di giunzione
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
};
skyImage.src = skydomeImagePath;

function drawSkydomeShader(viewMatrix, projectionMatrix) {
   gl.useProgram(skyboxProgram);

   var skyView = m4.copy(viewMatrix);
   skyView[12] = 0; skyView[13] = 0; skyView[14] = 0;

   var skyViewProj = m4.multiply(projectionMatrix, skyView);
   
   gl.uniformMatrix4fv(u_skyViewProjLocation, false, skyViewProj);

   gl.uniform1i(u_skyTextureLocation, 0);
   gl.activeTexture(gl.TEXTURE0);
   gl.bindTexture(gl.TEXTURE_2D, skyTexture);

   gl.depthMask(false); // Disable depth
   
   gl.bindBuffer(gl.ARRAY_BUFFER, vertex_buffer_skydome);
   gl.vertexAttribPointer(a_skyPositionLocation, 3, gl.FLOAT, false, 0, 0);
   gl.enableVertexAttribArray(a_skyPositionLocation);

   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index_buffer_skydome);
   gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);

   gl.depthMask(true);
}

/*=================== Drawing =================== */
var time_old = 0;

/**
 * Scene render loop.
 */
var render = function(time) {
   var dt = (time - time_old) * 0.001;
   time_old = time;

   updateViewMatrix(dt);

   prepareShaders();

   updateNoseAnimation(time);

   if(gameStatus == GAME_STATUS.ONGOING) {
      updateDragonPosition(dt);

      updateDockingMetrics();

      updateDockingMarkerVisibility();

      checkGameProgress();
   }

   updateEarthRotation();

   renderEntitiesToScene();

   drawInterface(dt);

   window.requestAnimationFrame(render); 
}

/**
 * Set uniform matrices and draw skydome shader.
 */
function prepareShaders() {

   // Clear and init shaders
   gl.enable(gl.DEPTH_TEST);
   gl.depthFunc(gl.LEQUAL);
   gl.clearColor(0.0, 0.0, 0.0, 1);
   gl.clearDepth(1.0);
   gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

   drawSkydomeShader(view_matrix, proj_matrix);

   gl.useProgram(shaderprogram);

   // global uniforms
   gl.uniformMatrix4fv(_Pmatrix, false, proj_matrix);
   gl.uniformMatrix4fv(_Vmatrix, false, view_matrix);
   gl.uniform3fv(_color, GREY_COLOR);
   gl.uniform3fv(_lightDirection, SUN_LIGHT_DIRECTION);
}

/**
 * Render entities to the scene using WebGL APIs.
 */
function renderEntitiesToScene() {

   entitiesList.forEach(entity => {

      if(!entity.visible || (entity.parent && !entity.parent.visible)) return;

      // Vertices
      gl.bindBuffer(gl.ARRAY_BUFFER, entity.vertexBuffer);
      gl.vertexAttribPointer(_position, 3, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(_position);

      // Normals
      gl.bindBuffer(gl.ARRAY_BUFFER, entity.normalsBuffer);
      gl.vertexAttribPointer(_normal, 3, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(_normal);

      // Texture
      gl.bindBuffer(gl.ARRAY_BUFFER, entity.uvBuffer);
      gl.vertexAttribPointer(_texCoord, 2, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(_texCoord);

      gl.uniform1i(_useTexture, entity.texture ? 1 : 0);
      if (entity.texture) {
         gl.activeTexture(gl.TEXTURE0);
         gl.bindTexture(gl.TEXTURE_2D, entity.texture);
         gl.uniform1i(_texture, 0);
      } else {
         gl.uniform3fv(_color, entity.color);
      }

      var mo_matrix = entity.getModelMatrix();
      gl.uniformMatrix4fv(_Mmatrix, false, mo_matrix);

      // inverse transposed model matrix for light
      // billboards use identity to keep normals aligned to the light
      var normalMatrix = entity.billboard ? m4.identity() : m4.transpose(m4.inverse(mo_matrix));
      gl.uniformMatrix4fv(_normalMatrix, false, normalMatrix);

      gl.drawArrays(entity.drawMode, 0, entity.vertexCount);
   });
}

/**
 * Update Camera parameters and View matrix according to the Camera mode.
 */
function updateViewMatrix(dt) {

   if (cameraMode === CAMERA_MODE.COCKPIT) {
      // Cockpit camera is lock on to the spacecraft's nose
      var forward = getDragonForward();
      var up = getDragonUp();

      var cPos = [
         dragonBody.position[0] + (forward[0] * CAMERA_COCKPIT_OFFSET[0]) + (up[0] * CAMERA_COCKPIT_OFFSET[1]),
         dragonBody.position[1] + (forward[1] * CAMERA_COCKPIT_OFFSET[0]) + (up[1] * CAMERA_COCKPIT_OFFSET[1]),
         dragonBody.position[2] + (forward[2] * CAMERA_COCKPIT_OFFSET[0]) + (up[2] * CAMERA_COCKPIT_OFFSET[1])
      ];

      var target = [
         cPos[0] + forward[0],
         cPos[1] + forward[1],
         cPos[2] + forward[2]
      ];
      eyePosition = cPos;
      view_matrix = m4.inverse(m4.lookAt(cPos, target, up));
   } else {
      // free camera position is updated every frame, incrementally according to changes in mouse position and pressed keys.
      // position update is prevented during game start.
      if(gameStatus != GAME_STATUS.STARTING) {
         updateFreeCameraPosition(dt);
      }

      // Third person view (set upright, view-up along +Y)
      var forward = [
         Math.cos(PHI) * Math.sin(THETA),
         Math.sin(PHI),
         -Math.cos(PHI) * Math.cos(THETA)
      ];
      var up = [0, 1, 0];

      var target = [
         cameraPos[0] + forward[0],
         cameraPos[1] + forward[1],
         cameraPos[2] + forward[2]
      ];

      eyePosition = cameraPos;
      view_matrix = m4.inverse(m4.lookAt(cameraPos, target, up));
   }
}

/**
 * Update docking marker visibility, hiding it when spacecraft is close to the station.
 */
function updateDockingMarkerVisibility() {
   if (rangeToStation < HATCH_RANGE_OPENING_THRESH) {
      dockingMarker.visible = false;
   }
}

/**
 * Compute updated parameters to evaluate the docking process.
 */
function updateDockingMetrics() {
   
   // Update metrics

   // Computing range (nose offset should actually be projected on each axis for more accuracy)
   var relPos = m4.subtractVectors(dragonBody.position, station.position);
   rangeToStation = -m4.dot(relPos, targetForward) - DOCKING_NOSE_OFFSET; // targetForward points into the station, so negate for outward distance

   // calcolo inclinazione rispetto alla stazione
   var fwd = getDragonForward();
   var compForward = m4.dot(fwd, targetForward);
   var compUp      = m4.dot(fwd, targetUp);
   var compRight   = m4.dot(fwd, targetRight);
   
   yawError   = Math.atan2(compRight, compForward);
   pitchError = Math.atan2(compUp,    compForward);

   var along = m4.dot(relPos, targetForward);
   var alongVec = targetForward.map(c => c * along);
   var lateral = m4.subtractVectors(relPos, alongVec);
   lateralError = m4.length(lateral);

   // lateral error split per axis, as lateralError alone would reject two offsets both within tolerance
   lateralUpError = m4.dot(lateral, targetUp);
   lateralRightError = m4.dot(lateral, targetRight);

   distanceToStation = m4.length(relPos);
}


/**
 * Update game status according to thresholds evaluation.
 */
function checkGameProgress() {

   // Spacecraft is too far, fail
   if(!isValueSafe(distanceToStation, DISTANCE_THRESH)) {
      endGame(GAME_STATUS.FAILED_ESCAPED_BOUNDARIES);
      return;
   }
   
   // Spacecraft approached the station with closed hatch, fail
   if(rangeToStation < HATCH_RANGE_OPENING_THRESH
      && isValueSafe(lateralError, HATCH_RANGE_OPENING_THRESH)
      && noseAnimationController
      && !noseAnimationController.open){
      endGame(GAME_STATUS.FAILED_HATCH_CLOSED);
      return;
   }

   // Docking in progress within thresholds
   if(rangeToStation > 0.0) return;

   // Thresholds evaluation at contact
   if(isValueSafe(lateralUpError, LATERAL_THRESH)
      && isValueSafe(lateralRightError, LATERAL_THRESH)
      && isValueSafe(yawError, YAW_THRESH)
      && isValueSafe(pitchError, PITCH_THRESH)
      && Math.abs(dragonVelocity[0]) <= RATE_THRESH) {
      endGame(GAME_STATUS.SUCCESS);
   }
   else {
      endGame(GAME_STATUS.FAILED_DOCKING);
   }

}

/**
 * Show or hide the touch pads used to pilot the spacecraft.
 * Used by mobile setup.
 */
function setTouchPadsVisibility(visible) {
   if(touchControls) {
      touchControls.classList.toggle('pads-hidden', !visible);
   }
}

/**
 * Start the game.
 */
function startGame() {
   setTouchPadsVisibility(true);
   setCameraMode(CAMERA_MODE.COCKPIT);
   dragonBody.visible = true;
   dockingMarker.visible = true;
   gameStatus = GAME_STATUS.ONGOING;
}

/**
 * End the game with the given status and set the camera.
 */
function endGame(status) {
   gameStatus = status;
   setCameraMode(CAMERA_MODE.FREE);
   setCameraPanoramaLocation();
   dockingMarker.visible = false;
   console.log("Game ended: " + status);
}

/**
 * Set the Camera on a panorama location, aimed towards the station.
 */
function setCameraPanoramaLocation() {
   cameraPos[0] = CAMERA_PANORAMA_POSITION[0];
   cameraPos[1] = CAMERA_PANORAMA_POSITION[1];
   cameraPos[2] = CAMERA_PANORAMA_POSITION[2];

   setFreeCameraAngles(m4.subtractVectors(station.position, cameraPos));
}

/**
 * Rotate the Earth entity.
 */
function updateEarthRotation() {
   if (earthEntity) {
      earthEntity.rotation[2] += EARTH_ROTATION_INCREMENT;

      // angle reset at 360°
      if (earthEntity.rotation[2] > Math.PI * 2) {
         earthEntity.rotation[2] -= Math.PI * 2;
      }
   }
}

/**
 * Toggle CameraMode between Cockpit view and Free view.
 */
function toggleCameraMode() {
   setCameraMode(cameraMode == CAMERA_MODE.COCKPIT ? CAMERA_MODE.FREE : CAMERA_MODE.COCKPIT);
}

/**
 * Apply the required camera mode.
 */
function setCameraMode(mode) {
   cameraMode = mode;

   if(mode == CAMERA_MODE.FREE) {
      setFreeCamera();
      dragonNose.visible = true;
   }
   else {
      dragonNose.visible = false; // avoid rendering nose to prevent it from covering the Camera
   }
   console.log("Set camera mode: " + mode);
}

/**
 * Set the free camera behind the spacecraft, aimed towards its direction.
 * Free view is only updated incrementally while moving (mouse and key changes)
 */
function setFreeCamera() {
   setCameraLookingForward();
   PHI -= FREE_CAMERA_TILT_DOWNWARD;

   var forward = [
      Math.cos(PHI) * Math.sin(THETA),
      Math.sin(PHI),
      -Math.cos(PHI) * Math.cos(THETA)
   ];
   cameraPos[0] = dragonBody.position[0] - forward[0] * CAMERA_FREE_OFFSET[0];
   cameraPos[1] = dragonBody.position[1] - forward[1] * CAMERA_FREE_OFFSET[0] + CAMERA_FREE_OFFSET[1];
   cameraPos[2] = dragonBody.position[2] - forward[2] * CAMERA_FREE_OFFSET[0];
}

/**
 * Change spacecraft's inertia parameters according to user interaction. 
 */
function handleDragonMovements(key) {

   var forward = getDragonForward();
   var up = getDragonUp(); // up side direction (solar panel trunk)
   var right = m4.cross(forward, up);

   switch(key) {
      // TRANSLATION

      case 'keyq':
         // translate backward
         dragonVelocity[0] -= forward[0] * PULSE_POSITION_DELTA;
         dragonVelocity[1] -= forward[1] * PULSE_POSITION_DELTA;
         dragonVelocity[2] -= forward[2] * PULSE_POSITION_DELTA;
         break;

      case 'keye':
         // translate forward
         dragonVelocity[0] += forward[0] * PULSE_POSITION_DELTA;
         dragonVelocity[1] += forward[1] * PULSE_POSITION_DELTA;
         dragonVelocity[2] += forward[2] * PULSE_POSITION_DELTA;
         break;

      case 'keyw':
         // translate up
         dragonVelocity[0] += up[0] * PULSE_POSITION_DELTA;
         dragonVelocity[1] += up[1] * PULSE_POSITION_DELTA;
         dragonVelocity[2] += up[2] * PULSE_POSITION_DELTA;
         break;

      case 'keys':
         // translate down
         dragonVelocity[0] -= up[0] * PULSE_POSITION_DELTA;
         dragonVelocity[1] -= up[1] * PULSE_POSITION_DELTA;
         dragonVelocity[2] -= up[2] * PULSE_POSITION_DELTA;
         break;

      case 'keya':
         // translate left
         dragonVelocity[0] -= right[0] * PULSE_POSITION_DELTA;
         dragonVelocity[1] -= right[1] * PULSE_POSITION_DELTA;
         dragonVelocity[2] -= right[2] * PULSE_POSITION_DELTA;
         break;

      case 'keyd':
         // translate right
         dragonVelocity[0] += right[0] * PULSE_POSITION_DELTA;
         dragonVelocity[1] += right[1] * PULSE_POSITION_DELTA;
         dragonVelocity[2] += right[2] * PULSE_POSITION_DELTA;
         break;

      // ROTATION yaw, pitch, roll

      case 'keyi':
      case 'numpad8':
         // pitch up
         dragonAngularVelocity[0] -= PULSE_ROTATION_DELTA;
         break;

      case 'keyk':
      case 'numpad2':
         // pitch down
         dragonAngularVelocity[0] += PULSE_ROTATION_DELTA;
         break;

      case 'keyj':
      case 'numpad4':
         // yaw left
         dragonAngularVelocity[2] -= PULSE_ROTATION_DELTA;
         break;

      case 'keyl':
      case 'numpad6':
         // yaw right
         dragonAngularVelocity[2] += PULSE_ROTATION_DELTA;
         break;

      case 'arrowleft':
      case 'numpad7':
         // roll left
         dragonAngularVelocity[1] -= PULSE_ROTATION_DELTA;
         break;

      case 'arrowright':
      case 'numpad9':
         // roll right
         dragonAngularVelocity[1] += PULSE_ROTATION_DELTA;
         break;
   }
}

/**
 * Update spacecraft's nose position when animation is active.
 * Depends on time parameter to calculate the right position.
 */
function updateNoseAnimation(time) {
   if (noseAnimationController && noseAnimationController.active) {
      noseAnimationController.animate(dragonNose, time);
   }
}

/**
 * Update spacecraft position according to elapsed time and inertia parameters.
 */
function updateDragonPosition(dt) {
   // linear inertia
   dragonBody.position[0] += dragonVelocity[0] * dt;
   dragonBody.position[1] += dragonVelocity[1] * dt;
   dragonBody.position[2] += dragonVelocity[2] * dt;

   // angular inertia
   dragonBody.rotation[0] = normalizeAngle(dragonBody.rotation[0] + dragonAngularVelocity[0] * dt);
   dragonBody.rotation[1] = normalizeAngle(dragonBody.rotation[1] + dragonAngularVelocity[1] * dt);
   dragonBody.rotation[2] = normalizeAngle(dragonBody.rotation[2] + dragonAngularVelocity[2] * dt);
}

/**
 * Set camera to look spacecraft's forward direction.
 */
function setCameraLookingForward() {
   setFreeCameraAngles(getDragonForward());
}

/**
 * Point the free camera along the given direction vector.
 */
function setFreeCameraAngles(forward) {
   THETA = Math.atan2(forward[0], -forward[2]);
   var xzLength = Math.sqrt(forward[0] * forward[0] + forward[2] * forward[2]);
   PHI = Math.atan2(forward[1], xzLength);
}

/**
 * Update camera position.
 * The function is called when CameraMode is set to Free.
 */
function updateFreeCameraPosition(dt) {
   var moveSpeed = FREE_CAMERA_SPEED * dt;
   var moveForward = [Math.sin(THETA), 0, -Math.cos(THETA)]; // Movement only on XZ plane
   var moveRight = m4.cross(moveForward, [0, 1, 0]);

   if (keys['keyw']) { cameraPos[0] += moveForward[0] * moveSpeed; cameraPos[2] += moveForward[2] * moveSpeed; }
   if (keys['keys']) { cameraPos[0] -= moveForward[0] * moveSpeed; cameraPos[2] -= moveForward[2] * moveSpeed; }
   if (keys['keya']) { cameraPos[0] -= moveRight[0] * moveSpeed; cameraPos[2] -= moveRight[2] * moveSpeed; }
   if (keys['keyd']) { cameraPos[0] += moveRight[0] * moveSpeed; cameraPos[2] += moveRight[2] * moveSpeed; }
   if (keys['keye']) { cameraPos[1] += moveSpeed; }
   if (keys['keyq']) { cameraPos[1] -= moveSpeed; }
}

/**
 * Update interface information
 */
function drawInterface(dt) {
   ctx.clearRect(0, 0, interfaceCanvas.width, interfaceCanvas.height);

   drawDebugInfo(dt);

   drawHelpInfo();

   if (gameStatus == GAME_STATUS.STARTING) {
      drawInitInfo();
   } else if(gameStatus == GAME_STATUS.ONGOING) {
      drawHUD();
   } else {
      drawEndGame();
   }
}

/**
 * Draw initial help information.
 */
function drawInitInfo() {

   var offset = 20;

   ctx.textAlign = 'center';
   ctx.textBaseline = 'middle';
   ctx.fillStyle = '#e4e4e4';
   ctx.shadowColor = '#e4e4e4';
   ctx.shadowBlur = 5;

   var fontSize = isTouchDevice ? 20 : 16;

   ctx.font = 'bold ' + (fontSize * 2 * hudScale) + 'px monospace';
   ctx.fillText("Crew Dragon Docking Simulator", centerX, centerY - offset * 2);

   ctx.shadowBlur = 1;
   ctx.font = (fontSize * hudScale) + 'px monospace';
   STARTING_STRING.split('\n').forEach((line, i) => {
      ctx.fillText(line, centerX, centerY + offset * (i + 1));
   });

   var beginString;
   if(isTouchDevice) {
      beginString = "[Touch] to start!"
   } else {
      beginString = "Press [Space] to start!"
   }
   ctx.fillText(beginString, centerX, centerY + offset * 8);
}

/**
 * Draw endgame informative message.
 */
function drawEndGame() {
   var resultString;
   var subtitleString;

   ctx.font = (14 * hudScale) + 'px monospace';
   ctx.textAlign = 'center';
   ctx.textBaseline = 'middle';
   ctx.shadowBlur = 5;

   if (gameStatus == GAME_STATUS.SUCCESS) {
      ctx.fillStyle = '#00ff00';
      ctx.shadowColor = '#00ff00';
      resultString = "Capture completed.";
      subtitleString = "Welcome to the ISS!";
   } else {
      ctx.fillStyle = '#ff0000';
      ctx.shadowColor = '#ff0000';
      resultString = "Docking failed.";

      if (gameStatus == GAME_STATUS.FAILED_HATCH_CLOSED) {
         subtitleString = "Hatch not configured for capture.";
      } else if (gameStatus == GAME_STATUS.FAILED_ESCAPED_BOUNDARIES) {
         subtitleString = "Departed approach corridor.";
      } else {
         subtitleString = "Contact outside capture docking hatch.";
      }
   }

   ctx.font = (28 * hudScale) + 'px monospace';
   ctx.fillText(resultString,
      centerX,
      centerY + ringHeight / 4 - verticalTextOffset);
   
   ctx.shadowBlur = 0;
   ctx.fillStyle = '#e4e4e4';
   ctx.font = (20 * hudScale) + 'px monospace';
   ctx.fillText(subtitleString,
      centerX,
      centerY + ringHeight / 4 - verticalTextOffset + 40);
}

/**
 * Draw HUD with docking information.
 * The HUD ring is only displayed in Cockpit view.
 */
function drawHUD() {
   if(cameraMode === CAMERA_MODE.COCKPIT) {

      // HUD ring images
      if(hudAssetsLoaded) {
         ctx.drawImage(
            hudRingImg,
            centerX - (ringWidth / 2),
            centerY - (ringHeight / 2),
            ringWidth,
            ringHeight
         );

         ctx.drawImage(
            hudRingInnerImg,
            centerX - (ringWidth / 2),
            centerY - (ringHeight / 2),
            ringWidth,
            ringHeight
         );
      }

      // === Axes info ===
      ctx.fillStyle = '#ccc';
      ctx.font = (14 * hudScale) + 'px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Labels
      ctx.fillText("ROLL", centerX, centerY - ringHeight / 2 + verticalTextOffset);
      ctx.fillText("YAW", centerX, centerY + ringHeight / 2 - verticalTextOffset);

      ctx.save();
      ctx.translate(centerX - ringWidth / 2 + horizontalTextOffset, centerY);
      ctx.rotate(Math.PI / 2);
      ctx.fillText("X Y Z", 0, 0);
      ctx.restore();

      ctx.save();
      ctx.translate(centerX + ringWidth / 2 - horizontalTextOffset, centerY);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText("PITCH", 0, 0);
      ctx.restore(); // Reset context transformations

      // Values
      ctx.fillStyle = '#00ff00';
      ctx.textAlign = 'left';

      // X
      ctx.fillText(dragonBody.position[0].toFixed(1) + " m",
         centerX - ringWidth / 2 + horizontalTextOffset * 2,
         centerY - 15 * hudScale);
      // Y
      ctx.fillText(dragonBody.position[1].toFixed(1) + " m",
         centerX - ringWidth / 2 + horizontalTextOffset * 2,
         centerY - 0);
      // Z
      ctx.fillText(dragonBody.position[2].toFixed(1) + " m",
         centerX - ringWidth / 2 + horizontalTextOffset * 2,
         centerY + 15 * hudScale);

      ctx.textAlign = 'right';

      // Pitch
      ctx.fillText(radToDeg(pitchError).toFixed(1) + "°",
         centerX + ringWidth / 2 - horizontalTextOffset * 2,
         centerY);
      ctx.textAlign = 'center';
      // Roll
      ctx.fillText(radToDeg(dragonBody.rotation[1]).toFixed(1) + "°",
         centerX,
         centerY - ringHeight / 2 + verticalTextOffset * 2);
      // Yaw
      ctx.fillText(radToDeg(yawError).toFixed(1) + "°",
         centerX,
         centerY + ringHeight / 2 - verticalTextOffset * 2);

   }

   ctx.textAlign = 'center';
   ctx.textBaseline = 'middle';
   ctx.fillStyle = '#ccc';
   ctx.font = (14 * hudScale) + 'px monospace';

   // Rate and Range
   ctx.fillText("RATE",
      centerX + ringWidth / 4 - horizontalTextOffset,
      centerY + ringHeight / 4 - verticalTextOffset);
   ctx.fillText("RANGE",
      centerX - ringWidth / 4 + horizontalTextOffset,
      centerY + ringHeight / 4 - verticalTextOffset);

   ctx.font = (12 * hudScale) + 'px monospace';
   ctx.fillStyle = '#00ff00';

   // Rate is presented with negative sign by convention
   ctx.fillText((dragonVelocity[0].toFixed(2)) + " m/s",
      centerX + ringWidth / 4 - horizontalTextOffset,
      centerY + ringHeight / 4 - verticalTextOffset + 15 * hudScale);

   ctx.fillStyle = '#24d2fd';
   ctx.fillText(rangeToStation.toFixed(1) + " m",
      centerX - ringWidth / 4 + horizontalTextOffset,
      centerY + ringHeight / 4 - verticalTextOffset + 15 * hudScale);

   // Hatch status
   if(noseAnimationController) {
      var hatchStatusString;

      ctx.font = (14 * hudScale) + 'px monospace';
      if(noseAnimationController.active) {
         ctx.fillStyle = 'orange';
         hatchStatusString = "[⦿] Hatch IN TRANSIT";
      }
      else if(noseAnimationController.open) {
         ctx.fillStyle = '#00ff00';
         hatchStatusString = "[◯] Hatch OPEN";
      } else {
         ctx.fillStyle = '#24d2fd';
         hatchStatusString = "[⬤] Hatch CLOSED";
      }
      ctx.fillText(hatchStatusString,
         centerX,
         centerY + ringHeight / 2 - verticalTextOffset * 4);
   }
}

/**
 * Display debug info through 2D Canvas when showDebugInfo flag is true.
 * Not available on touch screen devices.
 */
function drawDebugInfo(dt) {

   if(isTouchDevice) return;

   if (showDebugInfo) {

      var x = interfaceCanvas.width * 3/4;
      var y = 40;
      var offset = 25;
      var count = 1;

      ctx.fillStyle = '#00ff00';
      ctx.font = 'bold ' + (17 * hudScale) + 'px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      ctx.fillText("...::: DEBUG INFO :::...", x, y + offset * count++);

      var fps = (1 / dt).toFixed(1);
      ctx.fillText("FPS: " + fps, x, y + offset * count++);

      if(gameStatus != GAME_STATUS.ONGOING && gameStatus != GAME_STATUS.STARTING && gameStatus != GAME_STATUS.SUCCESS)
         ctx.fillStyle = 'orange';
      ctx.fillText("Game status: " + gameStatus, x, y + offset * count++);

      ctx.fillStyle = '#00ff00';
      ctx.fillText("Hatch opening threshold: " + HATCH_RANGE_OPENING_THRESH + "m", x, y + offset * count++);

      setTextColor(ctx, pitchError, PITCH_THRESH);
      ctx.fillText("Pitch error: " + pitchError.toFixed(4), x, y + offset * count++);

      setTextColor(ctx, yawError, YAW_THRESH);
      ctx.fillText("Yaw error: " + yawError.toFixed(4), x, y + offset * count++);

      setTextColor(ctx, lateralUpError, LATERAL_THRESH);
      ctx.fillText("Lateral error (up): " + lateralUpError.toFixed(4), x, y + offset * count++);

      setTextColor(ctx, lateralRightError, LATERAL_THRESH);
      ctx.fillText("Lateral error (right): " + lateralRightError.toFixed(4), x, y + offset * count++);

      setTextColor(ctx, dragonVelocity[0], RATE_THRESH);
      ctx.fillText("Rate: " + dragonVelocity[0].toFixed(2), x, y + offset * count++);

      setTextColor(ctx, distanceToStation, DISTANCE_THRESH - 10);
      ctx.fillText("Distance from Station: " + distanceToStation.toFixed(2), x, y + offset * count++);
   }
}

/**
 * Display instructions through 2D Canvas.
 * Not available on touch screen devices.
 */
function drawHelpInfo() {

   if(isTouchDevice) return;

   var x = 40;
   var y = 40;
   var offset = 20;

   ctx.fillStyle = '#00ff00';
   ctx.font = 'bold ' + (16 * hudScale) + 'px monospace';
   ctx.textAlign = 'left';
   ctx.textBaseline = 'middle';

   if(!showHelpInfo) {
      ctx.fillText("[?]  Show Help", x, y);
      if(gameStatus != GAME_STATUS.STARTING) {
         ctx.fillText("[C]  Toggle View", x, y + offset);
         ctx.fillText("[O]  Toggle Hatch", x, y + offset * 2);
      }
   } else {
      ctx.fillText("[?]  Hide Help", x, y);
      INSTRUCTIONS_STRING.split('\n').forEach((line, i) => {
         ctx.fillText(line, x, y + offset * (i + 1));
      });
   }
}


/**
 * Set the context text color according to the parameter's value.
 */
function setTextColor(ctx, value, threshold) {
   if(isValueSafe(value, threshold)) {
      ctx.fillStyle = '#00ff00';
   }
   else {
      ctx.fillStyle = 'orange';
   }
}

/**
 * Check whether the value satisfies its threshold.
 * Assume ideal center value is zero.
 */
function isValueSafe(value, threshold) {
   return -threshold < value && value < threshold;
}


// App entry point
init();
