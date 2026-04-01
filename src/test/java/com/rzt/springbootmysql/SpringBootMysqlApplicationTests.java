package com.rzt.springbootmysql;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

@SpringBootTest
class SpringBootMysqlApplicationTests {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void contextLoads() {
    }

    @Test
    void druidCanConnectToMysql() {
        Integer one = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
        assertEquals(1, one);
    }

    @Test
    void queryMtAddressFromFuintFood() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM ywwtest.2025年工时 LIMIT 20"
        );
        assertNotNull(rows);
        System.out.println("`ywwtest`.2025年工时 rows (up to 20) = " + rows.size());
        rows.forEach(System.out::println);
    }

}
