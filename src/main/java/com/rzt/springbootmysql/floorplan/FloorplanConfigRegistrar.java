package com.rzt.springbootmysql.floorplan;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(FloorplanConfig.class)
public class FloorplanConfigRegistrar {
}

