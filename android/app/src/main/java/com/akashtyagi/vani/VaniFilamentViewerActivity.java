package com.akashtyagi.vani;

import android.app.Activity;
import android.os.Bundle;
import android.view.Choreographer;
import android.view.Surface;
import android.view.SurfaceView;
import android.widget.FrameLayout;
import android.widget.Toast;
import com.google.android.filament.Box;
import com.google.android.filament.Camera;
import com.google.android.filament.Engine;
import com.google.android.filament.EntityManager;
import com.google.android.filament.Filament;
import com.google.android.filament.LightManager;
import com.google.android.filament.Renderer;
import com.google.android.filament.Scene;
import com.google.android.filament.Skybox;
import com.google.android.filament.SwapChain;
import com.google.android.filament.View;
import com.google.android.filament.Viewport;
import com.google.android.filament.android.UiHelper;
import com.google.android.filament.gltfio.Animator;
import com.google.android.filament.gltfio.AssetLoader;
import com.google.android.filament.gltfio.FilamentAsset;
import com.google.android.filament.gltfio.Gltfio;
import com.google.android.filament.gltfio.MaterialProvider;
import com.google.android.filament.gltfio.ResourceLoader;
import com.google.android.filament.gltfio.UbershaderProvider;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.nio.ByteBuffer;

/**
 * Native Google Filament 1.82.0 viewer for a user-supplied CC0/CC-BY `.glb` avatar.
 * Falls back gracefully with a toast and closes cleanly if GL/GLB init fails.
 */
public class VaniFilamentViewerActivity extends Activity implements Choreographer.FrameCallback {
    private SurfaceView surfaceView;
    private UiHelper uiHelper;
    private Engine engine;
    private Renderer renderer;
    private Scene scene;
    private View view;
    private Camera camera;
    private SwapChain swapChain;
    private MaterialProvider materialProvider;
    private AssetLoader assetLoader;
    private ResourceLoader resourceLoader;
    private FilamentAsset asset;
    private Animator animator;
    private int cameraEntity = 0;
    private int lightEntity = 0;
    private long startNanos = 0L;
    private Choreographer choreographer;
    private boolean active = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        File glb = VaniAvatarPlugin.glbFile(this);
        if (!glb.exists() || glb.length() < 20) {
            failAndClose("No .glb avatar file found.");
            return;
        }
        try {
            Filament.init();
            Gltfio.init();

            FrameLayout root = new FrameLayout(this);
            surfaceView = new SurfaceView(this);
            root.addView(surfaceView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            setContentView(root);

            engine = Engine.create();
            renderer = engine.createRenderer();
            scene = engine.createScene();
            view = engine.createView();
            cameraEntity = EntityManager.get().create();
            camera = engine.createCamera(cameraEntity);
            view.setScene(scene);
            view.setCamera(camera);

            Skybox skybox = new Skybox.Builder().color(0.05f, 0.08f, 0.14f, 1.0f).build(engine);
            scene.setSkybox(skybox);

            lightEntity = EntityManager.get().create();
            new LightManager.Builder(LightManager.Type.DIRECTIONAL)
                .color(1.0f, 0.98f, 0.95f)
                .intensity(80_000f)
                .direction(0.3f, -0.7f, -0.6f)
                .castShadows(false)
                .build(engine, lightEntity);
            scene.addEntity(lightEntity);

            byte[] raw;
            try (FileInputStream fis = new FileInputStream(glb);
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = fis.read(buf)) > 0) bos.write(buf, 0, n);
                raw = bos.toByteArray();
            }

            materialProvider = new UbershaderProvider(engine);
            assetLoader = new AssetLoader(engine, materialProvider, EntityManager.get());
            resourceLoader = new ResourceLoader(engine);
            ByteBuffer direct = ByteBuffer.allocateDirect(raw.length);
            direct.put(raw);
            direct.flip();
            asset = assetLoader.createAsset(direct);
            if (asset == null) {
                failAndClose("Filament could not parse this .glb file.");
                return;
            }
            resourceLoader.loadResources(asset);
            asset.releaseSourceData();
            scene.addEntities(asset.getEntities());
            animator = asset.getInstance().getAnimator();

            Box bb = asset.getBoundingBox();
            float[] c = bb.getCenter();
            float[] h = bb.getHalfExtent();
            float radius = Math.max(0.25f, Math.max(h[0], Math.max(h[1], h[2])));
            camera.lookAt(
                c[0], c[1] + radius * 0.25, c[2] + radius * 3.1,
                c[0], c[1], c[2],
                0.0, 1.0, 0.0
            );

            uiHelper = new UiHelper(UiHelper.ContextErrorPolicy.DONT_CHECK);
            uiHelper.setRenderCallback(new UiHelper.RendererCallback() {
                @Override
                public void onNativeWindowChanged(Surface surface) {
                    if (swapChain != null) engine.destroySwapChain(swapChain);
                    swapChain = engine.createSwapChain(surface);
                }

                @Override
                public void onDetachedFromSurface() {
                    if (swapChain != null) {
                        engine.destroySwapChain(swapChain);
                        engine.flushAndWait();
                        swapChain = null;
                    }
                }

                @Override
                public void onResized(int width, int height) {
                    view.setViewport(new Viewport(0, 0, width, height));
                    double aspect = height > 0 ? (double) width / (double) height : 1.0;
                    camera.setProjection(45.0, aspect, 0.05, 50.0, Camera.Fov.VERTICAL);
                }
            });
            uiHelper.attachTo(surfaceView);
            choreographer = Choreographer.getInstance();
            startNanos = System.nanoTime();
        } catch (Throwable t) {
            failAndClose("Filament init failed: " + t.getMessage());
        }
    }

    private void failAndClose(String msg) {
        Toast.makeText(this, msg + " Falling back to 2D/Canvas avatar.", Toast.LENGTH_LONG).show();
        finish();
    }

    @Override
    protected void onResume() {
        super.onResume();
        active = true;
        if (choreographer != null) choreographer.postFrameCallback(this);
    }

    @Override
    protected void onPause() {
        active = false;
        if (choreographer != null) choreographer.removeFrameCallback(this);
        super.onPause();
    }

    @Override
    public void doFrame(long frameTimeNanos) {
        if (!active || choreographer == null) return;
        choreographer.postFrameCallback(this);
        if (uiHelper == null || !uiHelper.isReadyToRender() || swapChain == null) return;
        if (animator != null && animator.getAnimationCount() > 0) {
            float elapsed = (frameTimeNanos - startNanos) / 1_000_000_000f;
            float dur = animator.getAnimationDuration(0);
            if (dur > 0f) {
                animator.applyAnimation(0, elapsed % dur);
                animator.updateBoneMatrices();
            }
        }
        if (renderer.beginFrame(swapChain, frameTimeNanos)) {
            renderer.render(view);
            renderer.endFrame();
        }
    }

    @Override
    protected void onDestroy() {
        active = false;
        if (choreographer != null) choreographer.removeFrameCallback(this);
        if (uiHelper != null) uiHelper.detach();
        if (engine != null) {
            if (asset != null && assetLoader != null) assetLoader.destroyAsset(asset);
            if (resourceLoader != null) resourceLoader.destroy();
            if (assetLoader != null) assetLoader.destroy();
            if (materialProvider != null) {
                materialProvider.destroyMaterials();
                materialProvider.destroy();
            }
            if (lightEntity != 0) engine.destroyEntity(lightEntity);
            if (cameraEntity != 0) engine.destroyEntity(cameraEntity);
            if (swapChain != null) engine.destroySwapChain(swapChain);
            if (renderer != null) engine.destroyRenderer(renderer);
            if (view != null) engine.destroyView(view);
            if (scene != null) engine.destroyScene(scene);
            engine.destroy();
        }
        super.onDestroy();
    }
}
