package com.rzt.springbootmysql.floorplan;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.floorplan.default")
public record FloorplanConfig(
        String imageUrl,
        Integer zoomThreshold,
        Bounds bounds,
        InitialView initialView,
        String corners,
        Boolean locked
) {
    public record Bounds(Double north, Double south, Double east, Double west) {}

    public record InitialView(Double centerLat, Double centerLng, Integer zoom) {}
}

