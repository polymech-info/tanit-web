import React, { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Bounds, Center, useBounds, GizmoHelper, GizmoViewcube, ContactShadows } from '@react-three/drei';
// Grid2X2, Circle — re-add when ENABLE_FLOOR_AIDS toolbar toggles are restored
import { Loader2, ChevronRight, ChevronDown, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useThreeDViewerToolbar } from '@/viewers/three/useThreeDViewerToolbar';
import type { ViewerWebStatus } from '@/bridge/hostBridge';
import { onHostMessage, postToHost } from '@/bridge/hostBridge';
import { fetchHostedArrayBuffer } from '@/bridge/hostedFileFetch';
import * as THREE from 'three';
// @ts-ignore
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
// @ts-ignore
// @ts-ignore
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
// @ts-ignore
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
// @ts-ignore
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
// @ts-ignore
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js';
// @ts-ignore
import { AMFLoader } from 'three/examples/jsm/loaders/AMFLoader.js';
// @ts-ignore
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
// @ts-ignore
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
// @ts-ignore
import { TDSLoader } from 'three/examples/jsm/loaders/TDSLoader.js';
// @ts-ignore
import { USDLoader } from 'three/examples/jsm/loaders/USDLoader.js';
// @ts-ignore
import { VRMLLoader } from 'three/examples/jsm/loaders/VRMLLoader.js';
// @ts-ignore
import { VTKLoader } from 'three/examples/jsm/loaders/VTKLoader.js';
import occtimportjs from 'occt-import-js';
import wasmUrl from 'occt-import-js/dist/occt-import-js.wasm';
import { DxfViewer as NativeDxfViewer } from 'dxf-viewer';

interface ThreeDViewerInnerProps {
    url: string;
    fileName?: string;
    viewerKind?: string;
    openscadSourceText?: string;
    showAppToolbar?: boolean;
}

type ParsedParamType = 'number' | 'boolean' | 'string';
type ParsedParam = {
    name: string;
    label: string;
    description?: string;
    group: string;
    type: ParsedParamType;
    value: number | boolean | string;
    min?: number;
    max?: number;
    step?: number;
};

function normalizeSkinAttributes(root: THREE.Object3D) {
    root.traverse((child: any) => {
        if (!child.isSkinnedMesh || !child.geometry || !child.skeleton) return;
        const position = child.geometry.getAttribute('position');
        const skinIndex = child.geometry.getAttribute('skinIndex');
        const skinWeight = child.geometry.getAttribute('skinWeight');
        if (!position || !skinIndex || !skinWeight) return;

        const vertexCount = position.count;
        const indices = new Float32Array(vertexCount * 4);
        const weights = new Float32Array(vertexCount * 4);
        const sourceCount = Math.min(vertexCount, skinIndex.count, skinWeight.count);
        for (let vertex = 0; vertex < sourceCount; vertex += 1) {
            let validWeight = 0;
            for (let component = 0; component < 4; component += 1) {
                const index = skinIndex.getComponent(vertex, component);
                const weight = skinWeight.getComponent(vertex, component);
                if (Number.isInteger(index) && index >= 0 && index < child.skeleton.bones.length && Number.isFinite(weight) && weight > 0) {
                    indices[vertex * 4 + component] = index;
                    weights[vertex * 4 + component] = weight;
                    validWeight += weight;
                }
            }
            if (validWeight === 0) weights[vertex * 4] = 1;
        }
        for (let vertex = sourceCount; vertex < vertexCount; vertex += 1) {
            // Some Collada files have unweighted morph vertices. Bind those to the
            // root bone so SkinnedMesh bounds and raycasting remain well-defined.
            weights[vertex * 4] = 1;
        }

        child.geometry.setAttribute('skinIndex', new THREE.Float32BufferAttribute(indices, 4));
        child.geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
        child.normalizeSkinWeights();
        child.boundingBox = null;
        child.boundingSphere = null;
    });
}

function disposeModelResources(model: THREE.BufferGeometry | THREE.Object3D) {
    if (model instanceof THREE.BufferGeometry) {
        model.dispose();
        return;
    }

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    const skeletons = new Set<THREE.Skeleton>();
    model.traverse((child: any) => {
        if (child.geometry?.isBufferGeometry) geometries.add(child.geometry);
        const childMaterials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
        for (const material of childMaterials) {
            materials.add(material);
            for (const value of Object.values(material)) {
                if ((value as any)?.isTexture) textures.add(value as THREE.Texture);
            }
        }
        if (child.isSkinnedMesh && child.skeleton) skeletons.add(child.skeleton);
    });
    textures.forEach((texture) => texture.dispose());
    materials.forEach((material) => material.dispose());
    geometries.forEach((geometry) => geometry.dispose());
    skeletons.forEach((skeleton) => skeleton.dispose());
}

function useModelGeometry(url: string, extension: string) {
    const [geometry, setGeometry] = useState<THREE.BufferGeometry | THREE.Object3D | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const currentGeometryRef = useRef<THREE.BufferGeometry | THREE.Object3D | null>(null);

    useEffect(() => {
        const previous = currentGeometryRef.current;
        currentGeometryRef.current = geometry;
        if (previous && previous !== geometry) disposeModelResources(previous);
    }, [geometry]);

    useEffect(() => () => {
        if (currentGeometryRef.current) disposeModelResources(currentGeometryRef.current);
        currentGeometryRef.current = null;
    }, []);

    useEffect(() => {
        let active = true;
        const controller = new AbortController();
        setIsLoading(true);
        setError(null);
        setGeometry(null);

        const load = async () => {
            try {
                // Determine format
                const ext = extension.toLowerCase();

                // DXF is drawn by `DxfNativeLayer` (separate viewer); skip fetch here so we do not set `error`.
                if (ext === 'dxf') {
                    if (active) {
                        setGeometry(null);
                        setError(null);
                        setIsLoading(false);
                    }
                    return;
                }

                if (['step', 'stp', 'iges', 'igs', 'brep', 'brp'].includes(ext)) {
                    // OpenCASCADE WASM parser for parametric boundary files
                    const fileBuffer = await fetchHostedArrayBuffer(url, controller.signal);
                    if (!active) return;

                    const occt = await occtimportjs({
                        locateFile: () => wasmUrl
                    });
                    if (!active) return;

                    const bytes = new Uint8Array(fileBuffer);
                    const result = ext === 'step' || ext === 'stp'
                        ? occt.ReadStepFile(bytes, null)
                        : ext === 'iges' || ext === 'igs'
                            ? occt.ReadIgesFile(bytes, null)
                            : occt.ReadBrepFile(bytes, null);

                    if (result?.success && result.meshes) {
                        const meshes: THREE.Mesh[] = [];
                        for (let resultMesh of result.meshes) {
                            const geometry = new THREE.BufferGeometry();
                            geometry.setAttribute('position', new THREE.Float32BufferAttribute(resultMesh.attributes.position.array, 3));
                            if (resultMesh.attributes.normal) {
                                geometry.setAttribute('normal', new THREE.Float32BufferAttribute(resultMesh.attributes.normal.array, 3));
                            }
                            // Let Three.js choose Uint16 or Uint32; forcing Uint16 corrupts large CAD meshes.
                            geometry.setIndex(resultMesh.index.array);

                            geometry.computeBoundingBox();
                            geometry.computeBoundingSphere();

                            const defaultColor = resultMesh.color
                                ? new THREE.Color(resultMesh.color[0], resultMesh.color[1], resultMesh.color[2])
                                : new THREE.Color('#cccccc');
                            const materials: THREE.MeshPhongMaterial[] = [
                                new THREE.MeshPhongMaterial({ color: defaultColor, specular: 0 }),
                            ];

                            // STEP/IGES can carry colors at face level. occt-import-js reports
                            // inclusive triangle ranges, which Three.js represents as material groups.
                            const faces = resultMesh.brep_faces ?? [];
                            for (const face of faces) {
                                const color = face.color
                                    ? new THREE.Color(face.color[0], face.color[1], face.color[2])
                                    : defaultColor;
                                materials.push(new THREE.MeshPhongMaterial({ color, specular: 0 }));
                            }
                            if (faces.length > 0) {
                                const triangleCount = resultMesh.index.array.length / 3;
                                let triangleIndex = 0;
                                let faceIndex = 0;
                                while (triangleIndex < triangleCount) {
                                    const first = triangleIndex;
                                    let last: number;
                                    let materialIndex: number;
                                    if (faceIndex >= faces.length) {
                                        last = triangleCount;
                                        materialIndex = 0;
                                    } else if (triangleIndex < faces[faceIndex].first) {
                                        last = faces[faceIndex].first;
                                        materialIndex = 0;
                                    } else {
                                        last = faces[faceIndex].last + 1;
                                        materialIndex = faceIndex + 1;
                                        faceIndex += 1;
                                    }
                                    geometry.addGroup(first * 3, (last - first) * 3, materialIndex);
                                    triangleIndex = last;
                                }
                            }

                            const mesh = new THREE.Mesh(geometry, materials.length > 1 ? materials : materials[0]);
                            mesh.name = resultMesh.name || `${ext.toUpperCase()} part`;
                            meshes.push(mesh);
                        }

                        type CadNode = {
                            name?: string;
                            meshes?: number[];
                            children?: CadNode[];
                        };
                        const buildCadTree = (node: CadNode): THREE.Group => {
                            const nodeGroup = new THREE.Group();
                            nodeGroup.name = node.name || `${ext.toUpperCase()} assembly`;
                            for (const meshIndex of node.meshes ?? []) {
                                const mesh = meshes[meshIndex];
                                if (mesh) nodeGroup.add(mesh.clone());
                            }
                            for (const child of node.children ?? []) {
                                nodeGroup.add(buildCadTree(child));
                            }
                            return nodeGroup;
                        };

                        const root = result.root
                            ? buildCadTree(result.root)
                            : new THREE.Group();
                        if (!result.root) {
                            root.name = `${ext.toUpperCase()} model`;
                            root.add(...meshes);
                        }
                        if (active) setGeometry(root);
                    } else {
                        throw new Error(`Empty ${ext.toUpperCase()} file or CAD conversion failed`);
                    }
                } else if ([
                    'stl', 'obj', 'gltf', 'glb', 'ply',
                    '3ds', '3mf', 'amf', 'dae', 'fbx',
                    'usd', 'usda', 'usdc', 'usdz',
                    'vrml', 'wrl', 'vtk', 'vtp',
                ].includes(ext)) {
                    const buf = await fetchHostedArrayBuffer(url, controller.signal);
                    const objectUrl = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
                    try {
                        if (ext === 'stl') {
                            const loader = new STLLoader();
                            const geo = await loader.loadAsync(objectUrl);
                            if (!active) {
                                disposeModelResources(geo);
                                return;
                            }
                            geo.computeVertexNormals();
                            geo.computeBoundingBox();
                            geo.computeBoundingSphere();
                            if (active) setGeometry(geo);
                        } else if (ext === 'obj') {
                            const loader = new OBJLoader();
                            const obj = await loader.loadAsync(objectUrl);
                            if (!active) {
                                disposeModelResources(obj);
                                return;
                            }
                            obj.traverse((child: any) => {
                                if (child.isMesh && child.geometry) {
                                    child.geometry.computeVertexNormals();
                                    child.geometry.computeBoundingBox();
                                    child.geometry.computeBoundingSphere();
                                }
                            });
                            if (active) setGeometry(obj);
                        } else if (ext === 'gltf' || ext === 'glb') {
                            const loader = new GLTFLoader();
                            const gltf = await loader.loadAsync(objectUrl);
                            if (!active) {
                                disposeModelResources(gltf.scene);
                                return;
                            }
                            normalizeSkinAttributes(gltf.scene);
                            gltf.scene.traverse((child: any) => {
                                if (child.isMesh && child.geometry) {
                                    child.geometry.computeVertexNormals();
                                    child.geometry.computeBoundingBox();
                                    child.geometry.computeBoundingSphere();
                                }
                            });
                            if (active) setGeometry(gltf.scene);
                        } else if (ext === 'ply') {
                            const loader = new PLYLoader();
                            const geo = await loader.loadAsync(objectUrl);
                            if (!active) {
                                disposeModelResources(geo);
                                return;
                            }
                            geo.computeVertexNormals();
                            geo.computeBoundingBox();
                            geo.computeBoundingSphere();
                            if (active) setGeometry(geo);
                        } else {
                            let object: THREE.Object3D;
                            if (ext === '3ds') {
                                object = await new TDSLoader().loadAsync(objectUrl);
                            } else if (ext === '3mf') {
                                object = await new ThreeMFLoader().loadAsync(objectUrl);
                            } else if (ext === 'amf') {
                                object = await new AMFLoader().loadAsync(objectUrl);
                            } else if (ext === 'dae') {
                                const collada = await new ColladaLoader().loadAsync(objectUrl);
                                if (!collada) throw new Error('Empty or invalid Collada file');
                                object = collada.scene;
                            } else if (ext === 'fbx') {
                                object = await new FBXLoader().loadAsync(objectUrl);
                            } else if (['usd', 'usda', 'usdc', 'usdz'].includes(ext)) {
                                object = await new USDLoader().loadAsync(objectUrl);
                            } else if (ext === 'vrml' || ext === 'wrl') {
                                object = await new VRMLLoader().loadAsync(objectUrl);
                            } else {
                                const geo = await new VTKLoader().loadAsync(objectUrl);
                                if (!active) {
                                    disposeModelResources(geo);
                                    return;
                                }
                                if (!geo.getAttribute('normal')) geo.computeVertexNormals();
                                geo.computeBoundingBox();
                                geo.computeBoundingSphere();
                                if (active) setGeometry(geo);
                                return;
                            }

                            if (!active) {
                                disposeModelResources(object);
                                return;
                            }
                            normalizeSkinAttributes(object);
                            object.traverse((child: any) => {
                                if (child.isMesh && child.geometry) {
                                    if (!child.geometry.getAttribute('normal')) child.geometry.computeVertexNormals();
                                    child.geometry.computeBoundingBox();
                                    child.geometry.computeBoundingSphere();
                                }
                            });
                            if (active) setGeometry(object);
                        }
                    } finally {
                        URL.revokeObjectURL(objectUrl);
                    }
                } else {
                    if (active) setError(`Unsupported 3D format: ${ext}`);
                }
            } catch (err: any) {
                if (err.name === 'AbortError') return;
                console.error("3D Load Error:", err);
                if (active) setError(err.message);
            } finally {
                if (active) setIsLoading(false);
            }
        };
        load();
        return () => {
            active = false;
            controller.abort();
        };
    }, [url, extension]);

    return { geometry, error, isLoading };
}

// -- Dynamic Headlight ------------------------------------
const Headlight: React.FC<{ enabled: boolean }> = ({ enabled }) => {
    const lightRef = useRef<THREE.SpotLight>(null);
    const { camera } = useThree();

    useFrame(() => {
        if (lightRef.current && enabled) {
            lightRef.current.position.copy(camera.position);
        }
    });

    if (!enabled) return null;

    return <spotLight ref={lightRef} intensity={2} angle={Math.PI / 4} penumbra={0.5} decay={1} distance={1000} castShadow />;
};

// =============================================================================
// WIP — floor grid / floor shadow (DISABLED)
// Blanked the WebGL scene after first paint; not an easy fix. Flip the flag and
// wire toolbar + <FloorAids> / <Center top> back in when revisiting.
// =============================================================================
const ENABLE_FLOOR_AIDS = false;

function useDarkMode() {
    const [isDark, setIsDark] = useState(() =>
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    );

    useEffect(() => {
        const root = document.documentElement;
        const sync = () => setIsDark(root.classList.contains('dark'));
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    return isDark;
}

/** World-space size of the loaded model for sizing floor aids. */
function getModelFootprint(model: THREE.BufferGeometry | THREE.Object3D | null): number {
    if (!model) return 10;
    const box = new THREE.Box3();
    if (model instanceof THREE.BufferGeometry) {
        if (!model.boundingBox) model.computeBoundingBox();
        if (model.boundingBox) box.copy(model.boundingBox);
    } else {
        box.setFromObject(model);
    }
    if (box.isEmpty()) return 10;
    const size = new THREE.Vector3();
    box.getSize(size);
    const footprint = Math.max(size.x, size.z, size.y * 0.5, 1);
    return Number.isFinite(footprint) ? footprint : 10;
}

/** Fit/clip without wedging the camera (NaN pos or near/far=0 blanks the whole GL scene). */
function fitBoundsSafe(
    bounds: ReturnType<typeof useBounds>,
    camera: THREE.Camera,
    object?: THREE.Object3D,
) {
    const { size, center, distance } = (object ? bounds.refresh(object) : bounds.refresh()).getSize();
    const maxSize = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(maxSize) || maxSize <= 1e-12 || !Number.isFinite(distance) || distance <= 1e-12) {
        return;
    }
    if (!Number.isFinite(camera.position.x) || camera.position.distanceToSquared(center) < 1e-10) {
        camera.position.set(center.x + distance, center.y + distance, center.z + distance);
    }
    bounds.clip().fit();
    if (!Number.isFinite(camera.position.x)) {
        camera.position.set(center.x + distance, center.y + distance, center.z + distance);
        if (camera instanceof THREE.PerspectiveCamera || camera instanceof THREE.OrthographicCamera) {
            camera.near = Math.max(distance / 100, 0.01);
            camera.far = Math.max(distance * 100, 100);
            camera.updateProjectionMatrix();
        }
    }
}

// Note: drei <Center top> places the model's *lowest* point on Y=0 (yes, `top`).
// <Center bottom> hangs the model under the plane — avoid that for a floor.
const FloorAids: React.FC<{
    showGrid: boolean;
    showShadow: boolean;
    isDark: boolean;
    footprint: number;
}> = ({ showGrid, showShadow, isDark, footprint }) => {
    const gridSize = Math.max(footprint * 6, 10);
    const divisions = 40;
    const shadowScale = Math.max(footprint * 2.5, 4);
    const sectionColor = isDark ? '#94a3b8' : '#64748b';
    const cellColor = isDark ? '#475569' : '#cbd5e1';

    if (!showGrid && !showShadow) return null;

    return (
        <group>
            {showGrid ? (
                <gridHelper
                    args={[gridSize, divisions, sectionColor, cellColor]}
                    frustumCulled={false}
                    position={[0, 0, 0]}
                />
            ) : null}
            {showShadow ? (
                <ContactShadows
                    position={[0, 0.001, 0]}
                    opacity={isDark ? 0.55 : 0.4}
                    scale={shadowScale}
                    blur={2.5}
                    far={Math.max(footprint, 2)}
                    resolution={1024}
                    color={isDark ? '#000000' : '#1e293b'}
                />
            ) : null}
        </group>
    );
};

// Keep WIP symbols referenced so the disabled path still typechecks / isn't DCE'd away.
void ENABLE_FLOOR_AIDS;
void useDarkMode;
void getModelFootprint;
void fitBoundsSafe;
void FloorAids;

// -- Model Renderer ---------------------------------------
const ModelRenderer: React.FC<{ geometry: THREE.BufferGeometry | THREE.Object3D | null; error: string | null; renderMode: 'solid' | 'wireframe' | 'edges'; hiddenNodes: Set<string> }> = ({ geometry, error, renderMode, hiddenNodes }) => {
    const bounds = useBounds();
    const groupRef = useRef<THREE.Group>(null);

    useEffect(() => {
        if (geometry) {
            const timer = setTimeout(() => {
                bounds.refresh().clip().fit();
            }, 50);
            return () => clearTimeout(timer);
        }
    }, [geometry, bounds]);

    useEffect(() => {
        if (!geometry || !groupRef.current) return;

        // Apply materials and spawn new edges
        const rootObj = geometry instanceof THREE.BufferGeometry ? groupRef.current : geometry;
        const spawnedEdges: THREE.LineSegments[] = [];

        rootObj.traverse((child: any) => {
            // Apply visibility from tree mapping
            if (hiddenNodes.has(child.uuid)) {
                child.visible = false;
            } else {
                child.visible = true;
            }

            if (child.isMesh && child.material) {
                const materials = Array.isArray(child.material) ? child.material : [child.material];
                for (const material of materials) {
                    if ('wireframe' in material) material.wireframe = (renderMode === 'wireframe');
                    material.needsUpdate = true;
                }

                if (renderMode === 'edges') {
                    const edgesGeo = new THREE.EdgesGeometry(child.geometry, 30);
                    const edgesMaterial = new THREE.LineBasicMaterial({ color: 0x000000, linewidth: 1 });
                    const edgeLines = new THREE.LineSegments(edgesGeo, edgesMaterial);
                    edgeLines.userData.isEdgeOverlay = true;
                    spawnedEdges.push(edgeLines);
                    // match transform
                    edgeLines.position.copy(child.position);
                    edgeLines.rotation.copy(child.rotation);
                    edgeLines.scale.copy(child.scale);

                    if (child.parent) {
                        child.parent.add(edgeLines);
                    } else {
                        rootObj.add(edgeLines);
                    }
                }
            }
        });

        return () => {
            for (const edge of spawnedEdges) {
                if (edge.parent) edge.parent.remove(edge);
                edge.geometry.dispose();
                const edgeMaterials = Array.isArray(edge.material) ? edge.material : [edge.material];
                edgeMaterials.forEach((material) => material.dispose());
            }
        };
    }, [geometry, renderMode, hiddenNodes]);

    if (error) {
        return (
            <mesh>
                <boxGeometry args={[1, 1, 1]} />
                <meshStandardMaterial color="#ef4444" wireframe />
            </mesh>
        );
    }

    if (!geometry) {
        return null;
    }

    return (
        <group
            ref={groupRef}
            dispose={null}
            onDoubleClick={(e) => {
                e.stopPropagation();
                // If they click on an edge overlay, zoom to its parent mesh instead
                const target = e.object.userData.isEdgeOverlay && e.object.parent ? e.object.parent : e.object;
                bounds.refresh(target).clip().fit();
            }}
        >
            {geometry instanceof THREE.BufferGeometry ? (
                <mesh geometry={geometry}>
                    <meshStandardMaterial
                        color="#888888"
                        roughness={0.5}
                        metalness={0.5}
                    />
                </mesh>
            ) : (
                <primitive object={geometry} />
            )}
        </group>
    );
};

// -- Model Tree ---------------------------------------
const ModelTreeNode: React.FC<{ node: THREE.Object3D; depth: number; hiddenNodes: Set<string>; toggleNode: (uuid: string) => void }> = ({ node, depth, hiddenNodes, toggleNode }) => {
    const [expanded, setExpanded] = useState(depth < 2);
    const isHidden = hiddenNodes.has(node.uuid);
    const hasChildren = node.children && node.children.length > 0 && !node.children.every(c => c.userData.isEdgeOverlay);

    if (node.userData.isEdgeOverlay) return null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
            <div style={{
                display: 'flex', alignItems: 'center', padding: '4px 8px',
                paddingLeft: `${depth * 12 + 8}px`,
                borderBottom: '1px solid var(--border)',
                userSelect: 'none'
            }}>
                <div
                    onClick={() => setExpanded(!expanded)}
                    style={{ width: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: hasChildren ? 'pointer' : 'default', opacity: hasChildren ? 1 : 0, marginRight: 4 }}
                >
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </div>
                <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: isHidden ? 0.5 : 1 }}>
                    {node.name || node.type}
                </div>
                <div
                    onClick={() => toggleNode(node.uuid)}
                    style={{ cursor: 'pointer', padding: 2, opacity: isHidden ? 0.5 : 1 }}
                >
                    {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </div>
            </div>
            {expanded && hasChildren && node.children.map(child => (
                <ModelTreeNode key={child.uuid} node={child} depth={depth + 1} hiddenNodes={hiddenNodes} toggleNode={toggleNode} />
            ))}
        </div>
    );
};

// -- DXF Native Layer ---------------------------------------
const DxfNativeLayer: React.FC<{ url: string }> = ({ url }) => {
    const dxfRef = useRef<HTMLDivElement>(null);
    const [isLoading, setIsLoading] = useState(true);

    // useLayoutEffect: ref must exist before `DxfViewer` measures the host (useEffect can see null in StrictMode).
    useLayoutEffect(() => {
        const el = dxfRef.current;
        if (!el) return;

        let viewer: NativeDxfViewer | null = null;
        let objectUrl: string | null = null;
        let active = true;
        const ac = new AbortController();
        setIsLoading(true);

        const isDark = document.documentElement.classList.contains('dark');
        const clearColor = new THREE.Color(isDark ? '#020817' : '#ffffff');

        (async () => {
            try {
                const buf = await fetchHostedArrayBuffer(url, ac.signal);
                if (!active) return;
                objectUrl = URL.createObjectURL(new Blob([buf], { type: 'application/octet-stream' }));
                if (!active) {
                    URL.revokeObjectURL(objectUrl);
                    objectUrl = null;
                    return;
                }
                viewer = new NativeDxfViewer(el, {
                    clearColor,
                    clearAlpha: 0,
                    canvasAlpha: true,
                    autoResize: true,
                    colorCorrection: true,
                });
                await viewer.Load({ url: objectUrl });
                if (active) setIsLoading(false);
            } catch (e: any) {
                if (e?.name === 'AbortError') return;
                console.error('DXF Load Error', e);
                if (active) setIsLoading(false);
            }
        })();

        const resizeObserver = new ResizeObserver(() => {
            if (viewer) {
                // @ts-ignore dxf-viewer Resize when present
                if (typeof viewer.Resize === 'function') viewer.Resize();
            }
        });
        resizeObserver.observe(el);

        return () => {
            active = false;
            ac.abort();
            resizeObserver.disconnect();
            if (viewer) viewer.Destroy();
            viewer = null;
            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
                objectUrl = null;
            }
        };
    }, [url]);

    return (
        <div className="absolute inset-0 overflow-hidden bg-transparent">
            {isLoading ? (
                <div
                    className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 bg-slate-50/80 dark:bg-surface-dark/80"
                    aria-busy="true"
                >
                    <Loader2 size={24} className="animate-spin text-primary" />
                    <span className="text-sm font-medium">Loading DXF…</span>
                </div>
            ) : null}
            {/* Keep host visible during load — opacity:0 broke WebGL init / sizing in WebView2 */}
            <div ref={dxfRef} className="relative h-full w-full min-h-[1px] min-w-[1px]" />
        </div>
    );
};

// -- Main Component ---------------------------------------
const ThreeDViewerInner: React.FC<ThreeDViewerInnerProps> = ({
    url,
    fileName = '3D Model',
    viewerKind = 'three',
    openscadSourceText = '',
    showAppToolbar = true,
}) => {
    const [renderMode, setRenderMode] = useState<'solid' | 'wireframe' | 'edges'>('edges');
    const [navMode, setNavMode] = useState<'orbit' | 'pan' | 'zoom'>('orbit');
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [showSidebar, setShowSidebar] = useState(false);
    const [sidebarTab, setSidebarTab] = useState<'structure' | 'properties'>('structure');
    const [extraLights, setExtraLights] = useState(true);
    // WIP floor aids (disabled) — see ENABLE_FLOOR_AIDS
    // const [showGrid, setShowGrid] = useState(true);
    // const [showFloorShadow, setShowFloorShadow] = useState(false);
    const [hiddenNodes, setHiddenNodes] = useState<Set<string>>(new Set());
    const [openScadParams, setOpenScadParams] = useState<ParsedParam[]>([]);
    const [openScadApplyBusy, setOpenScadApplyBusy] = useState(false);
    const [openScadParseError, setOpenScadParseError] = useState<string | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const isOpenScad = viewerKind === 'openscad';
    // const isDark = useDarkMode();

    const parts = fileName.split('.');
    const rawExt = parts.length > 1 ? parts[parts.length - 1] : '';
    const ext = rawExt.toLowerCase();
    const is3D = [
        'stl', 'obj', 'gltf', 'glb', 'ply',
        '3ds', '3mf', 'amf', 'dae', 'fbx',
        'step', 'stp', 'iges', 'igs', 'brep', 'brp',
        'usd', 'usda', 'usdc', 'usdz',
        'vrml', 'wrl', 'vtk', 'vtp',
    ].includes(ext);
    const canShowOpenScadPanel = useMemo(() => isOpenScad, [isOpenScad]);

    const parseOpenScadParams = (src: string): ParsedParam[] => {
        const out: ParsedParam[] = [];
        let activeGroup = 'General';
        let pendingDescription: string | undefined;
        const lines = src.split(/\r?\n/);
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;
            const groupMatch = line.match(/^\/\/\s*@group\s+(.+)$/i);
            if (groupMatch) {
                activeGroup = groupMatch[1].trim();
                pendingDescription = undefined;
                continue;
            }
            const descMatch = line.match(/^\/\/\s*@desc\s+(.+)$/i);
            if (descMatch) {
                pendingDescription = descMatch[1].trim();
                continue;
            }
            const rangeMatch = line.match(/^\/\/\s*@range\s+([\-0-9.]+)\s+([\-0-9.]+)(?:\s+([\-0-9.]+))?$/i);
            const sliderMeta = rangeMatch
                ? {
                    min: Number(rangeMatch[1]),
                    max: Number(rangeMatch[2]),
                    step: rangeMatch[3] !== undefined ? Number(rangeMatch[3]) : undefined,
                }
                : null;
            const assignMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*;\s*(?:\/\/\s*(.*))?$/);
            if (!assignMatch) continue;
            const name = assignMatch[1];
            const rhs = assignMatch[2].trim();
            const inlineComment = assignMatch[3]?.trim();
            const label = inlineComment && inlineComment.length > 0 ? inlineComment : name;

            if (/^(true|false)$/i.test(rhs)) {
                out.push({
                    name,
                    label,
                    description: pendingDescription,
                    group: activeGroup,
                    type: 'boolean',
                    value: /^true$/i.test(rhs),
                });
                pendingDescription = undefined;
                continue;
            }
            const strMatch = rhs.match(/^"((?:[^"\\]|\\.)*)"$/);
            if (strMatch) {
                out.push({
                    name,
                    label,
                    description: pendingDescription,
                    group: activeGroup,
                    type: 'string',
                    value: strMatch[1].replace(/\\"/g, '"'),
                });
                pendingDescription = undefined;
                continue;
            }
            const numVal = Number(rhs);
            if (Number.isFinite(numVal)) {
                const computedMin = sliderMeta?.min ?? Math.min(0, numVal);
                const computedMax = sliderMeta?.max ?? Math.max(numVal * 2 || 1, 1);
                const computedStep = sliderMeta?.step ?? Math.max((computedMax - computedMin) / 100, 0.01);
                out.push({
                    name,
                    label,
                    description: pendingDescription,
                    group: activeGroup,
                    type: 'number',
                    value: numVal,
                    min: computedMin,
                    max: computedMax,
                    step: computedStep,
                });
                pendingDescription = undefined;
            }
        }
        return out;
    };

    const toDefinesString = (params: ParsedParam[]): string => {
        const encode = (p: ParsedParam): string => {
            if (p.type === 'boolean') return `${p.name}=${p.value ? 'true' : 'false'}`;
            if (p.type === 'number') return `${p.name}=${Number(p.value)}`;
            const escaped = String(p.value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
            return `${p.name}="${escaped}"`;
        };
        return params.map((p) => `-D ${encode(p)}`).join(' ');
    };

    const groupedParams = useMemo(() => {
        const m = new Map<string, ParsedParam[]>();
        for (const p of openScadParams) {
            const arr = m.get(p.group);
            if (arr) arr.push(p);
            else m.set(p.group, [p]);
        }
        return Array.from(m.entries());
    }, [openScadParams]);

    // Load geometry strictly in the parent space so the UI tree can bind to it
    const { geometry, error, isLoading } = useModelGeometry(url, ext);
    // const modelFootprint = useMemo(() => getModelFootprint(geometry), [geometry]);

    useEffect(() => {
        const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    useEffect(() => {
        setHiddenNodes(new Set());
    }, [url]);

    const toggleFullscreen = useCallback(() => {
        if (!document.fullscreenElement) {
            containerRef.current?.requestFullscreen().catch(err => console.error(`Error entering fullscreen: ${err.message}`));
        } else {
            void document.exitFullscreen();
        }
    }, []);

    const toggleNode = (uuid: string) => {
        setHiddenNodes(prev => {
            const next = new Set(prev);
            if (next.has(uuid)) next.delete(uuid);
            else next.add(uuid);
            return next;
        });
    };

    useEffect(() => {
        if (!canShowOpenScadPanel) return;
        setShowSidebar(true);
        setSidebarTab('properties');
    }, [canShowOpenScadPanel]);

    useEffect(() => {
        if (!canShowOpenScadPanel) return;
        try {
            const parsed = parseOpenScadParams(openscadSourceText);
            setOpenScadParams(parsed);
            setOpenScadParseError(null);
        } catch (e: any) {
            setOpenScadParams([]);
            setOpenScadParseError(e?.message ?? 'Failed to parse OpenSCAD parameters');
        }
    }, [canShowOpenScadPanel, openscadSourceText]);

    useEffect(() => {
        if (!canShowOpenScadPanel) return;
        return onHostMessage((data) => {
            if (data.t !== 'vw_openscad_preview_result') return;
            setOpenScadApplyBusy(false);
        });
    }, [canShowOpenScadPanel]);

    const updateParam = (name: string, value: number | boolean | string) => {
        setOpenScadParams((prev) => prev.map((p) => (p.name === name ? { ...p, value } : p)));
    };

    const applyOpenScadDefines = () => {
        if (!canShowOpenScadPanel || openScadApplyBusy) return;
        setOpenScadApplyBusy(true);
        postToHost({
            t: 'vw_openscad_preview',
            defines: toDefinesString(openScadParams).trim(),
        });
    };

    const onNavMode = useCallback((mode: 'orbit' | 'pan' | 'zoom') => setNavMode(mode), []);
    const onRenderMode = useCallback((mode: 'solid' | 'wireframe' | 'edges') => setRenderMode(mode), []);
    const onToggleLights = useCallback(() => setExtraLights((value) => !value), []);
    const onToggleTree = useCallback(() => {
        if (showSidebar && sidebarTab === 'structure') {
            setShowSidebar(false);
            return;
        }
        setShowSidebar(true);
        setSidebarTab('structure');
    }, [showSidebar, sidebarTab]);
    const onToggleOpenScad = useCallback(() => {
        if (showSidebar && sidebarTab === 'properties') {
            setShowSidebar(false);
            return;
        }
        setShowSidebar(true);
        setSidebarTab('properties');
    }, [showSidebar, sidebarTab]);

    const { actions: fallbackToolbarActions } = useThreeDViewerToolbar({
        showAppToolbar,
        is3D,
        navMode,
        onNavMode,
        renderMode,
        onRenderMode,
        extraLights,
        onToggleLights,
        isFullscreen,
        onToggleFullscreen: toggleFullscreen,
        showTree: showSidebar && sidebarTab === 'structure',
        onToggleTree,
        showOpenScad: showSidebar && sidebarTab === 'properties',
        onToggleOpenScad,
        canShowOpenScad: canShowOpenScadPanel,
    });

    return (
        <div
            ref={containerRef}
            className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent"
        >
            {!showAppToolbar ? (
                <div
                    className="flex shrink-0 items-center justify-end gap-1 border-b py-1 px-2"
                    style={{ borderColor: 'var(--border)' }}
                >
                    {fallbackToolbarActions}
                </div>
            ) : null}

            <div className="relative flex min-h-0 flex-1">
                {ext === 'dxf' ? (
                    <div className="relative min-h-0 min-w-0 flex-1">
                        <DxfNativeLayer url={url} />
                    </div>
                ) : (
                    <>
                        <div className="relative min-h-0 min-w-0 flex-1">
                            {isLoading && (
                                <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, zIndex: 10, background: 'rgba(0,0,0,0.05)' }}>
                                    <Loader2 size={24} className="animate-spin text-primary" />
                                    <span className="text-sm font-medium">Loading 3D Model...</span>
                                </div>
                            )}
                            <Suspense fallback={
                                <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                                    <Loader2 size={16} className="animate-spin" /> Loading Engine...
                                </div>
                            }>
                                <Canvas
                                    className="!block h-full w-full touch-none"
                                    shadows
                                    camera={{ position: [5, 5, 5], fov: 50 }}
                                >
                                    <ambientLight intensity={0.5} />
                                    <directionalLight position={[10, 10, 10]} intensity={1} castShadow />
                                    <directionalLight position={[-10, -10, -10]} intensity={0.3} />
                                    <Headlight enabled={extraLights} />
                                    {/* WIP floor aids (disabled) — see ENABLE_FLOOR_AIDS
                                    <FloorAids
                                        showGrid={showGrid}
                                        showShadow={showFloorShadow}
                                        isDark={isDark}
                                        footprint={modelFootprint}
                                    />
                                    */}
                                    {/* No `observe` — it refits on camera moves and fights GizmoViewcube. No `clip` here — first layout can run before OrbitControls exists; ModelRenderer calls `clip()` after geometry loads. */}
                                    <Bounds fit margin={1.5}>
                                        {/* Flooring: use <Center top> (not bottom) when re-enabling FloorAids */}
                                        <Center>
                                            <ModelRenderer geometry={geometry} error={error} renderMode={renderMode} hiddenNodes={hiddenNodes} />
                                        </Center>
                                    </Bounds>

                                    {navMode === 'orbit' && (
                                        <OrbitControls
                                            makeDefault
                                            enableRotate
                                            enablePan
                                            enableZoom
                                            mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
                                        />
                                    )}
                                    {navMode === 'pan' && (
                                        <OrbitControls
                                            makeDefault
                                            enableRotate
                                            enablePan
                                            enableZoom
                                            mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
                                        />
                                    )}
                                    {navMode === 'zoom' && (
                                        <OrbitControls
                                            makeDefault
                                            enableRotate
                                            enablePan
                                            enableZoom
                                            mouseButtons={{ LEFT: THREE.MOUSE.DOLLY, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
                                        />
                                    )}
                                    <GizmoHelper alignment="top-right" margin={[80, 72]}>
                                        <GizmoViewcube
                                            color="#334155"
                                            hoverColor="#475569"
                                            textColor="#f8fafc"
                                            strokeColor="#0f172a"
                                            font='600 22px "Segoe UI",system-ui,sans-serif'
                                        />
                                    </GizmoHelper>
                                </Canvas>
                            </Suspense>
                        </div>

                        {showSidebar && (
                            <div style={{
                                width: 340,
                                borderLeft: '1px solid var(--border)',
                                background: 'var(--background)',
                                display: 'flex',
                                flexDirection: 'column',
                                minWidth: 280
                            }}>
                                <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                    <span style={{ fontSize: 12, fontWeight: 600 }}>Model Browser</span>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                        <button
                                            onClick={() => setSidebarTab('structure')}
                                            style={{
                                                padding: '4px 8px',
                                                borderRadius: 6,
                                                border: '1px solid var(--border)',
                                                background: sidebarTab === 'structure' ? 'var(--muted)' : 'var(--background)',
                                                fontSize: 12,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            Structure
                                        </button>
                                        {canShowOpenScadPanel ? (
                                            <button
                                                onClick={() => setSidebarTab('properties')}
                                                style={{
                                                    padding: '4px 8px',
                                                    borderRadius: 6,
                                                    border: '1px solid var(--border)',
                                                    background: sidebarTab === 'properties' ? 'var(--muted)' : 'var(--background)',
                                                    fontSize: 12,
                                                    cursor: 'pointer',
                                                }}
                                            >
                                                Properties
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                                {sidebarTab === 'structure' ? (
                                    <div className="pm-scroll" style={{ overflowY: 'auto', minHeight: 0 }}>
                                        {geometry ? (
                                            <ModelTreeNode node={geometry instanceof THREE.BufferGeometry ? new THREE.Mesh(geometry) : geometry} depth={0} hiddenNodes={hiddenNodes} toggleNode={toggleNode} />
                                        ) : (
                                            <div style={{ padding: 12, fontSize: 12, opacity: 0.75 }}>
                                                No model hierarchy available.
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="pm-scroll" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, overflowY: 'auto', minHeight: 0, scrollBehavior: 'smooth' }}>
                                        <div style={{ fontSize: 12, fontWeight: 600 }}>OpenSCAD defines</div>
                                        {openScadParseError ? (
                                            <div style={{ fontSize: 12, color: '#ef4444' }}>{openScadParseError}</div>
                                        ) : null}
                                        {groupedParams.length === 0 ? (
                                            <div style={{ fontSize: 12, opacity: 0.75 }}>
                                                No parameter assignments found. Add lines like `width = 20;` in your .scad.
                                            </div>
                                        ) : (
                                            <>
                                                {groupedParams.map(([group, params]) => (
                                                    <div key={group} style={{ border: '1px solid var(--border)', borderRadius: 6, padding: 8 }}>
                                                        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>{group}</div>
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                                            {params.map((p) => (
                                                                <div key={p.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                                                                        <span style={{ fontSize: 12 }}>{p.label}</span>
                                                                        {p.type === 'boolean' ? (
                                                                            <input
                                                                                type="checkbox"
                                                                                checked={Boolean(p.value)}
                                                                                onChange={(e) => updateParam(p.name, e.target.checked)}
                                                                            />
                                                                        ) : p.type === 'string' ? (
                                                                            <input
                                                                                value={String(p.value)}
                                                                                onChange={(e) => updateParam(p.name, e.target.value)}
                                                                                style={{ width: 170, border: '1px solid var(--border)', borderRadius: 6, padding: '4px 6px', fontSize: 12 }}
                                                                            />
                                                                        ) : (
                                                                            <input
                                                                                type="number"
                                                                                value={Number(p.value)}
                                                                                step={p.step ?? 0.01}
                                                                                onChange={(e) => updateParam(p.name, Number(e.target.value))}
                                                                                style={{ width: 90, border: '1px solid var(--border)', borderRadius: 6, padding: '4px 6px', fontSize: 12 }}
                                                                            />
                                                                        )}
                                                                    </div>
                                                                    {p.type === 'number' && p.min !== undefined && p.max !== undefined ? (
                                                                        <input
                                                                            type="range"
                                                                            min={p.min}
                                                                            max={p.max}
                                                                            step={p.step ?? 0.01}
                                                                            value={Number(p.value)}
                                                                            onChange={(e) => updateParam(p.name, Number(e.target.value))}
                                                                        />
                                                                    ) : null}
                                                                    {p.description ? <span style={{ fontSize: 11, opacity: 0.75 }}>{p.description}</span> : null}
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ))}
                                            </>
                                        )}
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                                            <span style={{ fontSize: 11, opacity: 0.75 }}>Updates compile into preview via -D defines.</span>
                                            <button
                                                onClick={applyOpenScadDefines}
                                                disabled={openScadApplyBusy}
                                                style={{
                                                    border: '1px solid var(--border)',
                                                    borderRadius: 6,
                                                    padding: '5px 10px',
                                                    background: 'var(--muted)',
                                                    cursor: openScadApplyBusy ? 'default' : 'pointer',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    opacity: openScadApplyBusy ? 0.7 : 1,
                                                }}
                                                title="Recompile OpenSCAD preview"
                                            >
                                                {openScadApplyBusy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                                Apply
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};

export function ThreeDViewerPane({ status }: { status: ViewerWebStatus }) {
    const f = status.features ?? {};
    const err = typeof f.threeError === 'string' ? f.threeError : '';
    const url = typeof f.threeModelUrl === 'string' ? f.threeModelUrl : '';
    const kind = typeof status.viewerKind === 'string' ? status.viewerKind : '';
    const openscadSourceText = typeof f.openscadSourceText === 'string' ? f.openscadSourceText : '';
    const fallbackName = kind === 'openscad' ? 'OpenSCAD preview' : '3D model';
    const fileName = typeof f.threeFileName === 'string' ? f.threeFileName : fallbackName;
    if (err) {
        const fsz = typeof f.threeFileSizeBytes === 'number' ? f.threeFileSizeBytes : 0;
        const maxB = typeof f.threeMaxBytes === 'number' ? f.threeMaxBytes : 0;
        return (
            <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center p-6 text-center text-slate-600 dark:text-slate-400">
                <p className="mb-2 text-sm">{err}</p>
                {fsz > 0 && maxB > 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-500">
                        ({(fsz / (1024 * 1024)).toFixed(2)} MB / max {(maxB / (1024 * 1024)).toFixed(0)} MB)
                    </p>
                ) : null}
            </div>
        );
    }
    if (!url) {
        return (
            <div className="flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm text-slate-500 dark:text-slate-400">
                No 3D model loaded.
            </div>
        );
    }
    return (
        <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
            <ThreeDViewerInner
                url={url}
                fileName={fileName}
                viewerKind={kind}
                openscadSourceText={openscadSourceText}
                showAppToolbar={f.showToolbar !== false}
            />
        </div>
    );
}
