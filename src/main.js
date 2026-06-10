import * as THREE from 'three';

const container = document.querySelector('#app');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x88aacc);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(4, 3, 6);
camera.lookAt(0, 0.5, 0);

const grid = new THREE.GridHelper(20, 20, 0x444444, 0x888888);
scene.add(grid);

const cube = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0xcc5533 })
);
cube.position.y = 0.5;
scene.add(cube);

scene.add(new THREE.HemisphereLight(0xddeeff, 0x334455, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(5, 8, 3);
scene.add(sun);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  cube.rotation.y += dt;
  renderer.render(scene, camera);
});
