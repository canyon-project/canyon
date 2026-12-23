package com.canyonjs.reactnativecoverage;

import com.facebook.react.BaseReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.module.model.ReactModuleInfo;
import com.facebook.react.module.model.ReactModuleInfoProvider;
import java.util.Collections;

public class CanyonReactNativeCoveragePackage extends BaseReactPackage {
  @Override
  public NativeModule getModule(String name, ReactApplicationContext context) {
    return NativeCanyonReactNativeCoverageSpec.NAME.equals(name)
        ? new CanyonReactNativeCoverageModule(context)
        : null;
  }

  @Override
  public ReactModuleInfoProvider getReactModuleInfoProvider() {
    return () ->
        Collections.singletonMap(
            NativeCanyonReactNativeCoverageSpec.NAME,
            new ReactModuleInfo(
                NativeCanyonReactNativeCoverageSpec.NAME,
                CanyonReactNativeCoverageModule.class.getName(),
                false,
                false,
                false,
                true));
  }
}
