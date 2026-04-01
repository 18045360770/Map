package com.rzt.springbootmysql.floorplan;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class FloorplanController {

    private final FloorplanConfig defaultConfig;

    public FloorplanController(FloorplanConfig defaultConfig) {
        this.defaultConfig = defaultConfig;
    }

    @GetMapping(value = "/api/floorplans/{buildingId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> getFloorplan(@PathVariable String buildingId) {
        if (!"default".equalsIgnoreCase(buildingId)) {
            // 先按计划实现最小可用版本；后续可扩展为多楼栋配置/从库读取
            throw new IllegalArgumentException("unknown buildingId: " + buildingId);
        }

        return Map.of(
                "imageUrl", defaultConfig.imageUrl(),
                "zoomThreshold", defaultConfig.zoomThreshold(),
                "bounds", Map.of(
                        "north", defaultConfig.bounds().north(),
                        "south", defaultConfig.bounds().south(),
                        "east", defaultConfig.bounds().east(),
                        "west", defaultConfig.bounds().west()
                ),
                "initialView", Map.of(
                        "center", new double[]{defaultConfig.initialView().centerLat(), defaultConfig.initialView().centerLng()},
                        "zoom", defaultConfig.initialView().zoom()
                ),
                "corners", defaultConfig.corners(),
                "locked", defaultConfig.locked() != null && defaultConfig.locked()
        );
    }
}

